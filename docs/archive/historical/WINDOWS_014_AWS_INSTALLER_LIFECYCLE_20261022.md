# AWS Windows Server 2022 — XL Billing 0.1.4 installer lifecycle QA

**Date:** 22 October 2026 (IST). **Scope:** disposable AWS Windows Server 2022, m7i-flex.large in Mumbai, temporary SSM-only setup. This is NOT customer acceptance, Windows 10/11 acceptance, or an interactive user/shortcut test.

## Exact source and artifacts

- Source baseline: cc36c109289a3210d1428738da8aff08bbc0541f; no application-code edits in this task.
- Source-matched release EXE SHA-256: 8c9099b3600e1317bce4c2e7acff27dca37e8f00885b970a382a289f697ac9d3.
- New unsigned 0.1.4 NSIS installer SHA-256: 9b215fb9085d71bfa0416b7ee99bf792583fb623f36c8845264092a13022c9d7; 3,626,976 bytes. Archived under ignored artifacts/windows-014/nsis-qa-20261022/; no generated binaries committed.
- Fictional verified SQLite backup SHA-256: 3cb8a28559e2abdcea14b47d5f5a3a4bc02ebcf519eb0d4df93881bad8818e82; 380,928 bytes, from earlier native recovery acceptance. No customer data.
- Private temporary S3 transfer, SSE-S3 and public access blocked; objects have one-day expiration. No public RDP ingress.

## Actual AWS execution and results

- Microsoft-signed WebView2 Evergreen and VC++ x64 prerequisites verified; EC2 SSM online, RDP Service on port 3389, without inbound security-group access.
- SSM command 57acb07e-efc0-41de-9635-abb29e668f76: installer silent /S exit 0, Windows uninstall registration present, version 0.1.4. Execution identity is NT AUTHORITY/SYSTEM, **not an ordinary user**.
- The actual 0.1.4 payload EXE and uninstaller were found under C:/Windows/SysWOW64/config/systemprofile/AppData/Local/XL Billing Preview; registration referred to the analogous System32 path. This special SYSTEM/WOW64 redirection made the first uninstaller lookup fail _before an uninstall was attempted_; no claim of a defect for normal user installs follows.
- Installed NSIS payload EXE has version 0.1.4 and SHA-256 3b1f0d480c12373ba073696c36ac1e1258c634639c5ba8dd42d417b1f39e6ea6. It differs from the standalone release EXE because Tauri NSIS packaging patches bundle metadata.
- SSM command 31ee8533-20b3-4ce1-a1e9-dc2b90cb5a58: uninstall exit **0**, EXE removed, uninstall registration removed; staged fictional SQLite bytes **unchanged**. Reinstall exit **0**, executable 0.1.4 restored; fictional SQLite SHA-256 **unchanged**. Thus **SYSTEM-context silent install/uninstall/reinstall and static-byte-preservation PASS**.
- Passwordless scheduled tasks for disposable local user xlqa-clean failed to register (unmapped identity, then Access Denied), so no normal-user GUI was launched.
- Synthetic SQLite was staged at rest and rehashed; it was not opened or migrated by the installed GUI, so this does **not** verify in-application data migration.

## Remaining gates

**NOT RUN / BLOCKED:** ordinary Windows user/shortcut GUI launch and workspace selection; genuine installed 0.1.1 -> 0.1.4 upgrade with invoice preservation; GUI import; physical print; fresh-client SmartScreen; Windows 10/11 acceptance. Windows Server 2022 does not certify Windows desktop client compatibility.

Both AWS EC2 instances (temporary Windows QA and existing Linux Nilesh-Cloud-PC) were deliberately stopped after testing. EBS/S3 storage may consume Free Plan credits while stopped; temporary IAM role, security group and S3 bucket remain for controlled follow-up.

**ONE NEXT TASK:** use AWS Systems Manager Fleet Manager Remote Desktop in the AWS console without public RDP, establish a real disposable Windows desktop user session, and then execute ordinary shortcut and genuine upgrade/data-preservation acceptance with fictional profiles. Customer pilot remains blocked until owner hardware/printing approval.
