//! Explicit synthetic scale measurement, not a machine-dependent CI time gate.
//! Run in release mode with `cargo test --release --test performance -- --ignored --nocapture`.
use rusqlite::Connection;
use serde_json::json;
use std::time::{Duration, Instant};
use xl_billing_core::*;

fn request(index: usize, party: &str, item: &str) -> InvoiceInput {
    InvoiceInput {
        idempotency_key: format!("synthetic-scale-{index}"),
        party_id: party.into(),
        invoice_date: "2026-10-16".into(),
        due_date: None,
        notes: "Synthetic performance fixture".into(),
        lines: vec![LineInput {
            item_id: item.into(),
            packs: "".into(),
            qty: "1".into(),
            rate_paise: "100".into(),
        }],
        discount: DiscountInput {
            kind: "AMOUNT".into(),
            value: "0".into(),
        },
        received_paise: "0".into(),
        payment_method: "Cash".into(),
        editor_state: None,
    }
}

fn distribution(samples: &mut [f64]) -> serde_json::Value {
    samples.sort_by(f64::total_cmp);
    json!({
        "samples": samples.len(),
        "minMs": samples[0],
        "medianMs": samples[samples.len() / 2],
        "p95Ms": samples[(samples.len() * 95 / 100).min(samples.len() - 1)],
        "maxMs": samples[samples.len() - 1],
    })
}

fn elapsed_ms(start: Instant) -> f64 {
    start.elapsed().as_secs_f64() * 1000.0
}

#[test]
#[ignore = "explicit 10k-item/5k-invoice synthetic disk benchmark; prints JSON timings"]
fn synthetic_scale_boot_save_and_lock_recovery() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("synthetic-scale.sqlite3");
    let backend = Backend::open(&path).unwrap();
    backend
        .save_business(BusinessInput {
            name: "Synthetic Scale Business".into(),
            address: "Synthetic".into(),
            phone: "".into(),
        })
        .unwrap();
    let mut parties = Vec::new();
    for index in 0..100 {
        parties.push(
            backend
                .create_party(PartyInput {
                    creation: None,
                    city: "".into(),
                    name: format!("Synthetic Party {index:03}"),
                    phone: "".into(),
                    address: "".into(),
                })
                .unwrap()
                .id,
        );
    }
    // Seed through audited application APIs with production durability settings.
    // No direct fixture INSERTs bypass financial snapshots or audit behavior.
    let seed_start = Instant::now();
    let mut items = Vec::new();
    for index in 0..10_000 {
        items.push(
            backend
                .create_item(ItemInput {
                    name: format!("Synthetic Item {index:05}"),
                    unit: "pcs".into(),
                    sale_rate_paise: "100".into(),
                    qty_precision: 0,
                    brand: "Synthetic".into(),
                    packing: "".into(),
                })
                .unwrap()
                .id,
        );
    }
    let item_seed_ms = elapsed_ms(seed_start);
    let seed_start = Instant::now();
    for index in 0..5_000 {
        backend
            .create_invoice(request(
                index,
                &parties[index % 100],
                &items[index % 10_000],
            ))
            .unwrap();
    }
    let invoice_seed_ms = elapsed_ms(seed_start);
    assert_eq!(backend.health().unwrap().integrity, "ok");
    drop(backend);

    let mut boot_samples = Vec::new();
    for _ in 0..10 {
        let start = Instant::now();
        let backend = Backend::open(&path).unwrap();
        boot_samples.push(elapsed_ms(start));
        drop(backend);
    }
    let backend = Backend::open(&path).unwrap();
    let mut bootstrap_samples = Vec::new();
    let mut last_rate_samples = Vec::new();
    let mut payload_bytes = 0;
    for _ in 0..25 {
        let start = Instant::now();
        let state = backend.bootstrap().unwrap();
        bootstrap_samples.push(elapsed_ms(start));
        assert_eq!(state.items.len(), 10_000);
        assert_eq!(state.invoices.len(), 5_000);
        assert_eq!(
            state
                .parties
                .iter()
                .map(|p| p.outstanding_paise.parse::<i64>().unwrap())
                .sum::<i64>(),
            500_000
        );
        payload_bytes = serde_json::to_vec(&state).unwrap().len();
        let start = Instant::now();
        assert_eq!(
            backend.last_rate(&parties[99], &items[4_999]).unwrap(),
            Some("100".into())
        );
        assert!(backend
            .last_rate(&parties[99], &items[9_999])
            .unwrap()
            .is_none());
        last_rate_samples.push(elapsed_ms(start));
    }
    let mut save_samples = Vec::new();
    let mut refresh_samples = Vec::new();
    for index in 5_000..5_025 {
        let start = Instant::now();
        let invoice = backend
            .create_invoice(request(index, &parties[index % 100], &items[index]))
            .unwrap();
        save_samples.push(elapsed_ms(start));
        let start = Instant::now();
        let state = backend.bootstrap().unwrap();
        assert!(state.invoices.iter().any(|row| row.id == invoice.id));
        refresh_samples.push(elapsed_ms(start));
    }
    // Hold an independent SQLite writer for longer than the production busy timeout.
    // Only the lock is injected through SQL; all business writes still use the API.
    let pending = request(5_025, &parties[25], &items[5_025]);
    backend.save_draft(pending.clone()).unwrap();
    let blocker = Connection::open(&path).unwrap();
    blocker.execute_batch("BEGIN IMMEDIATE").unwrap();
    let start = Instant::now();
    let error = backend.create_invoice(pending.clone()).unwrap_err();
    let locked_save_ms = elapsed_ms(start);
    assert!(error.contains("busy"), "unexpected lock error: {error}");
    assert!(start.elapsed() >= Duration::from_secs(4));
    blocker.execute_batch("ROLLBACK").unwrap();
    let before = backend.bootstrap().unwrap();
    assert_eq!(before.invoices.len(), 5_025);
    assert_eq!(
        before.draft.as_ref().unwrap().idempotency_key,
        pending.idempotency_key
    );
    let retried = backend.create_invoice(pending.clone()).unwrap();
    assert_eq!(backend.create_invoice(pending).unwrap().id, retried.id);
    let after = backend.bootstrap().unwrap();
    assert_eq!(after.invoices.len(), 5_026);
    assert!(after.draft.is_none());
    assert!(retried.invoice_number.ends_with("005026"));
    let health = backend.health().unwrap();
    assert_eq!(health.integrity, "ok");
    assert_eq!(health.foreign_key_violations, 0);
    println!(
        "XL_PERFORMANCE_JSON={}",
        json!({
            "syntheticOnly": true,
            "backend": "Rust application APIs / SQLite WAL synchronous FULL; release profile recommended",
            "platform": { "os": std::env::consts::OS, "arch": std::env::consts::ARCH },
            "fixture": { "items": 10_000, "invoices": 5_000, "parties": 100 },
            "itemSeedMs": item_seed_ms, "invoiceSeedMs": invoice_seed_ms,
            "reopen": distribution(&mut boot_samples),
            "bootstrap": distribution(&mut bootstrap_samples), "bootstrapJsonBytes": payload_bytes,
            "lastRateExistingAndMissingPair": distribution(&mut last_rate_samples),
            "saveInvoice": distribution(&mut save_samples), "postSaveBootstrap": distribution(&mut refresh_samples),
            "lockedSaveMs": locked_save_ms, "lockedSaveError": error,
            "lockRecovery": "no partial invoice, number gap or duplicate; retry clears draft; integrity and FK checks pass",
            "limitations": "No native IPC/UI/paint timing; browser search and Windows event-loop responsiveness require separate acceptance"
        })
    );
}
