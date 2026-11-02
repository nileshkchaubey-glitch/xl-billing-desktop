# PR #8 evidence identity

All records are synthetic. Earlier evidence is preserved with its original source identity.

- `a6ba0b5/`: application fix, initial successful local suite/geometry/PDF/native-smoke evidence. Hosted CI later exposed a premature draft-wait condition in the new test, recorded in the verification report.
- `0c21fb9/`: stronger persisted-Qty restart gate; complete local 27-scenario suite and exact 12 geometry attachments. Application files are unchanged from `a6ba0b5`. Native Windows passed 18 checks but exposed an asynchronous DOM-read race in the existing revision/reopen test.
- `7e0df5e/`: final native harness render waits with original assertions retained. Quality, 19 native GUI checks, installed lifecycle and independent native PDF/owner byte inspection all passed. Application/browser files remain identical to their identified local test sources.

Windows JSON is extracted exactly from completed workflow logs; binary ZIPs and native screenshots/PDFs are retained in the linked GitHub artifacts. An independent Actions job downloaded and inspected those existing bytes. No local visual inspection of Windows screenshots is claimed. Browser screenshots were visually reviewed.

See [the final verification report](../../PR8_VERIFICATION.md) for runs, results, screenshots, executable hashes and owner gates.
