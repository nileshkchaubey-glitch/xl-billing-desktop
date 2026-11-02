# Independent restored-focus acceptance review

Native/browser test source: `f3d6714f3ddfcd02adda2bc9c04499a0e23d81f6`.

The separate read-only reviewer checked the starting implementation's existing focus behavior: focusing the combobox opens a fresh query; Escape closes it and restores the selected label without calling `onChange` or `onChosen`; Tab then follows normal focus order to Bill date instead of accepting a visible match. This handles development StrictMode and production rendering without changing application behavior.

The exact Party-name assertion is retained. Native full-draft equality is checked before and after Escape/Tab, and the browser regression also compares the complete recovered draft. All Item/rate, money, restart, historical invoice and PDF assertions remain. No forced DOM focus/scroll, new sleeps, retries or removed criteria were introduced. Independent review, syntax and whitespace checks passed. The parent-executed focused Rust-backed browser suite passed **4/4** after the correction. Full hosted/native results are recorded separately.

Production `apps` and `packages` remain byte-identical to application commit `5ed2d7d2b681e312a5ab8897af166842d8833ad3`.
