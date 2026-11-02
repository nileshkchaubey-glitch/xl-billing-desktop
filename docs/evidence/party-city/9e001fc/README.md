# Final Issue #7 test source

Final application/test build source: `9e001fc733680c4ac08f64de87a44b4d2f8ee857`. Production `apps`/`packages` trees are byte-identical to implementation commit `00e1a29e9aa97e1d0fcbb1aeea26c7da135aa928`; this commit strengthens only browser/native keyboard acceptance.

The earlier Windows run at `00e1a29` completed **19 PASS, 1 FAIL, 0 BLOCKED**. Its City check appended a query to an already-focused restored Party name. Native F2 focuses that input but does not reselect existing text; the helper now uses real Ctrl+A replacement and asserts exact query plus persisted City after restart. The matching browser regression passes with actual keyboard typing. No application behavior or acceptance criterion was weakened.

Final hosted Windows, installer and independent artifact results are recorded in this directory. Local 55 frontend/59 Rust results and original 29-test browser run are retained under [the implementation source evidence](../00e1a29/README.md). See [the verification report](../../../ISSUE_7_VERIFICATION.md) for limitations.
