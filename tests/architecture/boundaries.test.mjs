import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  analyzeSource,
  importViolation,
} from '../../scripts/check-architecture.mjs';

const editor = 'apps/desktop/src/features/invoice-entry/InvoiceEditor.tsx';
test('checks static, re-export, dynamic and CommonJS import edges using the TypeScript AST', () => {
  for (const statement of [
    'import x from "../../../../../scripts/test-bridge";',
    'export { x } from "../../../../../scripts/test-bridge";',
    'const x = import("../../../../../scripts/test-bridge");',
    'const x = require("../../../../../scripts/test-bridge");',
    'const x = import(target);',
  ])
    assert.equal(analyzeSource(editor, statement).length, 1, statement);
});
test('shared modules and feature composition have explicit dependency direction', () => {
  assert.match(
    importViolation(
      'apps/desktop/src/lib/money.ts',
      '../features/invoices/InvoiceDetail',
    ),
    /Shared code/,
  );
  assert.match(importViolation(editor, '../../app/App'), /composition/);
  assert.match(
    importViolation(editor, '../sales/SalesRegister'),
    /Cross-feature/,
  );
  assert.equal(importViolation(editor, '../masters/MasterDialogs'), null);
  assert.equal(
    importViolation(
      'apps/desktop/src/features/invoices/InvoiceAmendment.tsx',
      '../masters/MasterDialogs',
    ),
    null,
  );
  assert.equal(
    importViolation(
      'apps/desktop/src/features/invoices/InvoiceAmendment.tsx',
      '../invoice-entry/localItemSearch',
    ),
    null,
  );
  assert.equal(
    importViolation(
      'apps/desktop/src/features/invoices/AmendmentRate.tsx',
      '../invoice-entry/RateHistory',
    ),
    null,
  );
  assert.match(
    importViolation(
      'apps/desktop/src/features/invoices/InvoiceAmendment.tsx',
      '../invoice-entry/useLastRate',
    ),
    /Cross-feature/,
  );
  assert.equal(
    importViolation(
      'apps/desktop/src/features/settings/Settings.tsx',
      '../business/BusinessForm',
    ),
    null,
  );
  assert.equal(
    importViolation(editor, '../../../../../packages/contracts'),
    null,
  );
  assert.match(
    importViolation(
      'packages/contracts/index.ts',
      '../../apps/desktop/src/app/App',
    ),
    /Shared contracts/,
  );
});
test('native access stays in the two declared adapters', () => {
  assert.match(importViolation(editor, '@tauri-apps/api/core'), /Native APIs/);
  for (const adapter of [
    'services/billing-api.ts',
    'app/hooks/useWindowCloseProtection.ts',
  ])
    assert.equal(
      importViolation(`apps/desktop/src/${adapter}`, '@tauri-apps/api/core'),
      null,
    );
  assert.match(
    importViolation(editor, '@tauri-apps/plugin-sql'),
    /Native APIs/,
  );
  assert.match(importViolation(editor, 'node:fs'), /infrastructure/);
});
test('Party history may reuse only the saved-document renderer across features', () => {
  const history = 'apps/desktop/src/features/invoice-entry/PartyHistory.tsx';
  assert.equal(importViolation(history, '../invoices/InvoiceDocument'), null);
  assert.match(
    importViolation(history, '../invoices/InvoiceDetail'),
    /Cross-feature/,
  );
  assert.match(
    importViolation(editor, '../invoices/InvoiceDocument'),
    /Cross-feature/,
  );
});
test('checks browser persistence identifiers while ignoring comments and text', () => {
  assert.equal(
    analyzeSource(editor, 'localStorage.setItem("invoice", data)').length,
    1,
  );
  assert.equal(
    analyzeSource(editor, 'window.indexedDB.open("billing")').length,
    1,
  );
  assert.equal(
    analyzeSource(
      editor,
      '// localStorage\nconst note = "localStorage is text";',
    ).length,
    0,
  );
});
test('keeps default language English and preserves currency, symbols and customer variables', () => {
  assert.equal(
    analyzeSource(
      editor,
      'const label = "\u0939\u093f\u0928\u094d\u0926\u0940";',
    ).length,
    1,
  );
  assert.equal(
    analyzeSource(
      editor,
      'const label = "\u0a97\u0ac1\u0a9c\u0ab0\u0abe\u0aa4\u0ac0";',
    ).length,
    1,
  );
  assert.equal(
    analyzeSource(editor, 'const x = <p>₹ Total × Qty · {customer.name}</p>;')
      .length,
    0,
  );
  assert.equal(
    analyzeSource(
      editor,
      '// import bad from "../../app/App"\nconst x = "import(ignored)";',
    ).length,
    0,
  );
});
test('reviewed read-only feature exceptions stay file-specific', () => {
  for (const [file, target] of [
    ['sales/SalesRegister.tsx', '../invoices/invoicePaymentStatus'],
    ['settings/InvoicePrintSettings.tsx', '../invoices/InvoiceDocument'],
    ['settings/InvoicePrintSettings.tsx', '../invoices/printOptions'],
    ['payments/receiptExport.ts', '../reports/reportExport'],
  ]) {
    assert.equal(
      importViolation(`apps/desktop/src/features/${file}`, target),
      null,
    );
  }
  assert.match(
    importViolation(
      'apps/desktop/src/features/payments/Payments.tsx',
      '../reports/reportExport',
    ),
    /Cross-feature/,
  );
  assert.match(
    importViolation(
      'apps/desktop/src/features/settings/Settings.tsx',
      '../invoices/InvoiceDocument',
    ),
    /Cross-feature/,
  );
});
