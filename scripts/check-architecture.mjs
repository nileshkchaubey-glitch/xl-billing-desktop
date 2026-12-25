/** Narrow source-boundary checks, not a security sandbox or a full Rust parser. */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('../', import.meta.url));
const sourceRoot = 'apps/desktop/src/';
const normalize = (value) => value.replaceAll('\\', '/');
const testOnly =
  /(?:^|\/)(?:tests?|scripts|fixtures)(?:\/|$)|\.(?:test|spec|fixtures)\.[cm]?[jt]sx?$/;
const nativeAdapters = new Set([
  `${sourceRoot}services/billing-api.ts`,
  // Reads the screen and sets the zoom of the web view (#207).
  `${sourceRoot}services/word-size.ts`,
  `${sourceRoot}app/hooks/useWindowCloseProtection.ts`,
]);
const featureOf = (file) =>
  file.match(/^apps\/desktop\/src\/features\/([^/]+)\//)?.[1];
const featureEdges = new Set([
  'invoice-entry:masters',
  'purchase-entry:masters',
  'settings:business',
  // Read-only profit behind one shared eye, on the bill and the Sale list (#104).
  'invoices:profit',
  'sales:profit',
]);
// Cross-feature reuse is limited to the specific reviewed files below.
const featureFileEdges = new Set([
  // The history panel embeds only the read-only invoice snapshot renderer.
  `${sourceRoot}features/invoice-entry/PartyHistory.tsx:${sourceRoot}features/invoices/InvoiceDocument`,
  // Sales reads saved invoice/payment lifecycle status, never financial mutation.
  `${sourceRoot}features/sales/SalesRegister.tsx:${sourceRoot}features/invoices/invoicePaymentStatus`,
  // Last bills on Home uses the same read-only status words as Sales (#232).
  `${sourceRoot}features/dashboard/Dashboard.tsx:${sourceRoot}features/invoices/invoicePaymentStatus`,
  // Print Settings reuses the immutable invoice document and pure visibility options.
  `${sourceRoot}features/settings/InvoicePrintSettings.tsx:${sourceRoot}features/invoices/InvoiceDocument`,
  `${sourceRoot}features/settings/InvoicePrintSettings.tsx:${sourceRoot}features/invoices/printOptions`,
  // New Purchase reuses the pure Item search and stock-quantity text helpers.
  `${sourceRoot}features/purchase-entry/PurchaseLines.tsx:${sourceRoot}features/invoice-entry/localItemSearch`,
  `${sourceRoot}features/purchase-entry/PurchaseLines.tsx:${sourceRoot}features/invoice-entry/stockHint`,
  // The purchase page reuses the round-off text helper of New Purchase (#99).
  `${sourceRoot}features/purchases/PurchaseDetailPage.tsx:${sourceRoot}features/purchase-entry/purchaseModel`,
  // Recycle Bin lists purchase bin entries read-only through list_purchases (#99).
  `${sourceRoot}features/recycle-bin/RecycleBin.tsx:${sourceRoot}features/purchases/purchaseRegisterModel`,
  // Supplier statement (#101) reuses the read-only statement print sheet.
  `${sourceRoot}features/payments-out/SupplierPanel.tsx:${sourceRoot}features/reports/StatementPrintPreview`,
  // Explain profit (#104) reuses the pure cost-per-unit text of the stock pages.
  `${sourceRoot}features/profit/ProfitPanel.tsx:${sourceRoot}features/stock/stockCountModel`,
]);

export function importViolation(file, specifier) {
  file = normalize(file);
  const target = specifier.startsWith('.')
    ? path.posix.normalize(path.posix.join(path.posix.dirname(file), specifier))
    : specifier;
  if (testOnly.test(target))
    return 'Production code must not import test infrastructure';
  if (specifier.startsWith('@tauri-apps/') && !nativeAdapters.has(file))
    return 'Native APIs belong in the explicit transport or shell lifecycle adapter';
  if (/sqlite|node:|^(?:fs|child_process)$/.test(specifier))
    return 'Frontend code must not import database or process infrastructure';
  if (file.startsWith('packages/contracts/') && target.startsWith(sourceRoot))
    return 'Shared contracts must not depend on the application';
  const feature = featureOf(file);
  if (feature && target.startsWith(`${sourceRoot}app/`))
    return 'Features must not depend on application composition';
  const targetFeature = featureOf(target);
  if (
    feature &&
    targetFeature &&
    feature !== targetFeature &&
    !featureEdges.has(`${feature}:${targetFeature}`) &&
    !featureFileEdges.has(`${file}:${target}`)
  )
    return 'Cross-feature dependency requires an explicit, reviewed boundary';
  if (
    /^apps\/desktop\/src\/(?:components|lib|services)\//.test(file) &&
    /^apps\/desktop\/src\/(?:app|features)\//.test(target)
  )
    return 'Shared code must not depend on feature or application modules';
  return null;
}

export function analyzeSource(file, source) {
  const parsed = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const findings = [];
  const report = (node, message) => {
    const { line } = parsed.getLineAndCharacterOfPosition(
      node.getStart(parsed),
    );
    findings.push(`${file}:${line + 1}: ${message}`);
  };
  function checkModule(node) {
    if (!ts.isStringLiteralLike(node)) {
      report(
        node,
        'Use literal module paths so dependency boundaries remain inspectable',
      );
      return;
    }
    const violation = importViolation(file, node.text);
    if (violation) report(node, `${violation}: ${node.text}`);
  }
  function visit(node) {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier
    )
      checkModule(node.moduleSpecifier);
    if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) &&
          node.expression.text === 'require')) &&
      node.arguments[0]
    )
      checkModule(node.arguments[0]);
    // Currency, symbols and customer values remain supported; these scripts are
    // reserved for isolated compatibility data rather than default UI literals.
    if (
      (ts.isStringLiteralLike(node) || ts.isJsxText(node)) &&
      /[\p{Script=Devanagari}\p{Script=Gujarati}]/u.test(node.text)
    )
      report(
        node,
        'Keep Hindi/Gujarati literals in isolated compatibility tests',
      );
    if (
      ts.isPropertyAccessExpression(node) &&
      ['localStorage', 'sessionStorage', 'indexedDB'].includes(node.name.text)
    )
      report(
        node,
        'Business persistence belongs behind the native billing contract',
      );
    if (
      ts.isIdentifier(node) &&
      ['localStorage', 'sessionStorage', 'indexedDB'].includes(node.text) &&
      !(ts.isPropertyAccessExpression(node.parent) && node.parent.name === node)
    )
      report(
        node,
        'Business persistence belongs behind the native billing contract',
      );
    ts.forEachChild(node, visit);
  }
  visit(parsed);
  return findings;
}

function filesIn(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? filesIn(file) : [file];
  });
}

export function checkRepository(directory = root) {
  const findings = [];
  const production = [sourceRoot, 'packages/contracts/']
    .flatMap((folder) => filesIn(path.join(directory, folder)))
    .map((file) => normalize(path.relative(directory, file)))
    .filter((file) => /\.tsx?$/.test(file) && !testOnly.test(file));
  for (const file of production)
    findings.push(
      ...analyzeSource(file, readFileSync(path.join(directory, file), 'utf8')),
    );
  // Keep the financial domain independent without introducing another crate.
  for (const file of filesIn(
    path.join(directory, 'apps/desktop/src-tauri/src/domain'),
  )) {
    const source = readFileSync(file, 'utf8');
    if (
      /\b(?:crate::(?:application|infrastructure)|tauri::|rusqlite::)/.test(
        source,
      )
    )
      findings.push(
        `${normalize(path.relative(directory, file))}: Domain must remain independent of application and infrastructure`,
      );
  }
  const bridge = readFileSync(
    path.join(directory, 'apps/desktop/src/main.tsx'),
    'utf8',
  );
  if (/test-bridge|VITE_TEST_ADAPTER/.test(bridge))
    findings.push('Production entry point must not select a test transport');
  return { findings, files: production.length };
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const result = checkRepository();
  if (result.findings.length) {
    console.error(result.findings.join('\n'));
    process.exitCode = 1;
  } else
    console.log(
      `Architecture boundaries passed for ${result.files} production TypeScript modules and the Rust domain.`,
    );
}
