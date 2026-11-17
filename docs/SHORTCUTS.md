# Keyboard shortcuts

The following are XL Billing shortcuts proposed by the blueprint, not claims about Vyapar. Platform validation must be recorded in [VERIFICATION.md](archive/historical/VERIFICATION.md). Browser automation cannot establish conflicts with Windows menus, accessibility software or a real printer dialog.

| Action                 | Intended key                 | Constraint                                                                |
| ---------------------- | ---------------------------- | ------------------------------------------------------------------------- |
| Focus Party            | F2                           | Retain the current draft                                                  |
| Save                   | F8                           | Do not repeat while saving; backend request key also prevents duplication |
| Save & Print           | F9                           | Save first; print only confirmed persisted detail                         |
| Choose a lookup result | Up/Down, Enter               | Keep focus in the combobox; announce selected result                      |
| Advance/add item row   | Enter on last editable field | Do not submit the whole form unexpectedly                                 |
| Close lookup/dialog    | Escape                       | Do not silently discard a draft                                           |
| New Sale               | Alt+S, proposed only         | Adopt only after checking native-menu conflicts                           |
| Help                   | ?, proposed only             | Do not intercept ordinary text input                                      |

Tab/Shift+Tab must follow visible field order. Enter behavior must preserve normal text editing where applicable. Do not override browser/OS reserved combinations. Visible labels and a discoverable help control remain available without memorizing shortcuts. Check the actual UI and automated keyboard scenario before treating any proposed key as implemented.
