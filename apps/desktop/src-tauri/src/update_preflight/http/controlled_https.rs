use crate::{
    update_preflight::{
        download::{self, DownloadError},
        offer_session::OfferSession,
        release_control::ControlError,
        release_feed::{FeedError, UpdateFeed},
        PreflightError, VerifiedRelease,
    },
    workspace::Workspace,
    Backend,
};
use reqwest::{Certificate, ClientBuilder};
use semver::Version;
use sha2::{Digest, Sha256};
use std::{
    cell::RefCell,
    env, fs,
    net::{Ipv4Addr, SocketAddr},
    path::{Path, PathBuf},
    sync::Arc,
};
use url::Url;

const HOST: &str = "xl-billing-updater-qa.test";
const WRONG_HOST: &str = "xl-billing-updater-wrong.test";
const CHANNEL: &str = "isolated-qa";

struct Loopback {
    port: u16,
    root: Option<Certificate>,
}

thread_local! {
    static LOOPBACK: RefCell<Option<Loopback>> = const { RefCell::new(None) };
}

pub(super) fn configure(builder: ClientBuilder, url: &Url) -> ClientBuilder {
    LOOPBACK.with_borrow(|fixture| {
        let Some(fixture) = fixture else {
            return builder;
        };
        let host = url.host_str().unwrap();
        assert!(matches!(host, HOST | WRONG_HOST));
        let address = SocketAddr::from((Ipv4Addr::LOCALHOST, fixture.port));
        let builder = builder.resolve(host, address);
        match &fixture.root {
            Some(root) => builder.tls_certs_only([root.clone()]),
            None => builder,
        }
    })
}

pub(super) fn report(error: &reqwest::Error) {
    if LOOPBACK.with_borrow(Option::is_some) {
        eprintln!("Controlled HTTPS request failed: {error:?}");
    }
}

fn verify_packaged_target(release: &VerifiedRelease, artifacts: &Path) {
    let target = release
        .verify_installed_target(
            &fs::read(artifacts.join("installed-target.json")).unwrap(),
            &fs::read_to_string(artifacts.join("installed-target.json.sig")).unwrap(),
        )
        .unwrap();
    let _pinned = target
        .verify_file(&artifacts.join("bundle-target/debug"))
        .unwrap();
}

#[test]
#[ignore = "requires the actual signed NSIS artifact and recorded HTTPS probe bodies"]
fn artifact_from_independent_https_probe() {
    let artifacts = PathBuf::from(env::var_os("XL_QA_ARTIFACT_DIR").unwrap());
    let public_key = fs::read_to_string(artifacts.join("update-qa.key.pub")).unwrap();
    let release = UpdateFeed::new(&format!("https://{HOST}"), CHANNEL, &public_key)
        .unwrap()
        .verify_response(
            &Version::new(0, 1, 13),
            11,
            &fs::read(artifacts.join("https-probe-feed.json")).unwrap(),
        )
        .unwrap();
    let package = fs::read(artifacts.join("https-probe-download.exe")).unwrap();
    assert!(package.starts_with(b"MZ"));
    release.verify_installer(&package).unwrap();
    verify_packaged_target(&release, &artifacts);
    println!(
        "Verified HTTPS probe artifact: {} bytes, sha256 {:x}",
        package.len(),
        Sha256::digest(&package)
    );
}

#[test]
#[ignore = "requires a disposable signed NSIS artifact and the loopback HTTPS fixture"]
fn signed_nsis_over_controlled_https() {
    struct Reset;
    impl Drop for Reset {
        fn drop(&mut self) {
            LOOPBACK.take();
        }
    }

    let artifacts = PathBuf::from(env::var_os("XL_QA_ARTIFACT_DIR").unwrap());
    let port = env::var("XL_QA_HTTPS_PORT")
        .unwrap()
        .parse::<u16>()
        .unwrap();
    assert_ne!(port, 0);
    let root = Certificate::from_pem(&fs::read(artifacts.join("https-root.pem")).unwrap()).unwrap();
    let public_key = fs::read_to_string(artifacts.join("update-qa.key.pub")).unwrap();
    let installed = Version::new(0, 1, 13);
    let feed = UpdateFeed::new(&format!("https://{HOST}"), CHANNEL, &public_key).unwrap();
    let wrong = UpdateFeed::new(&format!("https://{WRONG_HOST}"), CHANNEL, &public_key).unwrap();

    LOOPBACK.set(Some(Loopback { port, root: None }));
    let _reset = Reset;
    tauri::async_runtime::block_on(async {
        assert!(matches!(
            feed.check(&installed, 11).await,
            Err(FeedError::Unavailable)
        ));

        LOOPBACK.set(Some(Loopback {
            port,
            root: Some(root),
        }));
        assert!(matches!(
            wrong.check(&installed, 11).await,
            Err(FeedError::Unavailable)
        ));

        let session = OfferSession::new(Arc::new(Workspace::new(
            Backend::open(":memory:").unwrap(),
            PathBuf::new(),
        )));
        let release = feed.check(&installed, 11).await.unwrap().unwrap();
        let offer = session
            .publish(session.begin_check().unwrap(), release)
            .unwrap();
        let consent = session.consume(&offer.id).unwrap();
        let downloaded = download::download(&consent).await.unwrap();
        let name = downloaded
            .release()
            .installer_url()
            .path_segments()
            .unwrap()
            .next_back()
            .unwrap();
        let local = fs::read(artifacts.join(name)).unwrap();
        assert!(local.starts_with(b"MZ"));
        assert_eq!(downloaded.bytes(), local.as_slice());
        println!(
            "Verified NSIS over HTTPS: {} bytes, sha256 {:x}",
            local.len(),
            Sha256::digest(&local)
        );

        verify_packaged_target(downloaded.release(), &artifacts);
        println!("Verified signed target metadata against the packaged payload copy");
        assert_eq!(
            download::download(&consent).await.err(),
            Some(DownloadError::Unavailable)
        );
        drop(downloaded);
        drop(consent);

        for expected in [
            DownloadError::Approval(ControlError::NotApproved),
            DownloadError::Unverified(PreflightError::InstallerDigestMismatch),
        ] {
            let release = feed.check(&installed, 11).await.unwrap().unwrap();
            let offer = session
                .publish(session.begin_check().unwrap(), release)
                .unwrap();
            let consent = session.consume(&offer.id).unwrap();
            assert_eq!(download::download(&consent).await.err(), Some(expected));
            println!("Rejected {expected:?}");
        }
    });
}
