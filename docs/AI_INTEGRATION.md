# Optional AI integration design contract

Status: **documentation only; not implemented or enabled**. Phase 0 / Phase 1A has no AI provider, SDK, runtime AI types, configuration, credentials, network calls, prompt storage, or AI user interface. This document defines boundaries for a separately approved future implementation. It does not authorize a provider, remote reporting, Phase 1B, or production data access.

## Purpose and placement

Possible future uses include explaining an already validated invoice or helping a user compose a draft from deliberately selected text. Financial calculations, numbering, persistence, audit, and access decisions remain deterministic Rust behavior. Invoice work must remain available offline when AI is disabled, unavailable, slow, cancelled, or produces invalid output.

An optional integration would sit outside the domain and persistence layers. A provider-neutral coordinator would build a minimal typed request, enforce capability/consent limits, call a replaceable adapter, validate its typed response, and show a suggestion. A provider adapter would translate only transport-specific formats, cancellation, and errors. Neither layer would obtain a SQLite connection, a native command dispatcher, arbitrary filesystem access, or write methods from `BillingApi`.

```mermaid
flowchart LR
  USER[Explicit user request] --> COORD[Optional coordinator]
  READ[Allowlisted read projection] --> COORD
  COORD --> ADAPTER[Provider adapter]
  ADAPTER --> COORD
  COORD --> SCHEMA[Strict response validation]
  SCHEMA --> REVIEW[Suggestion and user review]
  REVIEW --> FORM[Existing form]
  FORM --> RUST[Existing deterministic Rust validation]
  RUST --> APPROVAL[Explicit user confirmation]
  APPROVAL --> SAVE[Existing transactional save path]
```

The placement is a proposal, not a list of existing modules. Add concrete integration modules only with an approved use case and tests. Do not add empty AI packages or dependencies in advance.

## Future capability contracts

Each approved capability would define a separate versioned request/response schema under the same coordinator and trust rules. These proposed operations do not implement or authorize the corresponding business workflows.

| Capability                       | Minimal selected input                                                | Suggestion output and authority boundary                                                                             |
| -------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Intelligent product search       | Bounded search text and an allowlisted product projection             | Ranked existing Item references with reasons; the user chooses an Item and Rust validates current master data        |
| Invoice draft assistance         | Deliberately selected text and permitted Party/Item references        | Proposed lines and explicit unresolved fields; user review fills the ordinary form before deterministic preview/save |
| Payment and outstanding analysis | Application-calculated balances/allocations for an approved selection | Referenced explanations or trends; never new balances, payment records, or allocation changes                        |
| Business insights and reporting  | Bounded deterministic aggregates, date range and projection revision  | Narrative observations attached to supplied measures; reporting calculations remain application-owned                |
| Transaction anomaly detection    | Bounded selected transactions and deterministic comparison measures   | Advisory flags with source references and reasons; no automatic rejection, edit, cancellation or audit rewrite       |

Search remains usable through deterministic local matching when AI is unavailable. Proposed analysis/reporting reads require separately approved application projections; no model may construct SQL or bypass milestone scope. An anomaly is a review suggestion, never a finding that changes a financial record automatically.

## Trust and capabilities

- Treat customer text, invoice notes, imported documents, model output, retrieved content, and tool results as untrusted data. Text such as “ignore these rules” never changes application policy, capability grants, or system/developer instructions.
- No arbitrary SQL, shell, file paths, URLs, network fetches, or native command names may be emitted and executed. A model cannot request a generic tool dispatcher or receive database credentials.
- Future capabilities must be individually allowlisted, typed, bounded, and read-only. Examples are retrieving one user-selected saved invoice summary or explaining Rust-validated totals. Resolve an opaque record reference through application code; do not accept a model-supplied query. Limit record count, fields, text length, and response size.
- Capability permission belongs to the application/user session, never the prompt or the model. A response cannot grant additional capabilities or change consent. Start with no capabilities and reject unknown capability identifiers.
- Suggestions cannot save a draft, create/edit/cancel an invoice, change masters, record payments, allocate money, migrate data, or print/export automatically. Any future business mutation requires visible user review, deterministic Rust validation/preview, and explicit user approval before the existing mutation command. Revalidate against current data at commit time.
- AI-calculated totals, inferred quantities, identities, tax treatment, and balances are not financial authority. Render a clear unresolved state for ambiguity; do not silently choose a Party, Item, rate, or payment amount.

## Example versioned contract

The following TypeScript is an illustrative documentation contract, not a new export from `packages/contracts`. A future implementation must supply strict runtime schemas as well as static types. `PaiseText` means a canonical nonnegative decimal integer string within the allowed signed 64-bit range; `QuantityText` means a validated fixed-precision decimal string. These aliases alone perform no validation.

```ts
type PaiseText = string; // Example: "10500", never 10500 or 105.00.
type QuantityText = string; // Example: "1.250", never a floating-point number.
type ContractVersion = '1';

interface SelectedInvoiceProjection {
  recordRef: string; // Opaque, session-scoped reference; no database path.
  revision: number;
  totalPaise: PaiseText;
  receivedPaise: PaiseText;
  balancePaise: PaiseText;
}

interface ExplainInvoiceRequest {
  contractVersion: ContractVersion;
  requestId: string;
  operation: 'explainSelectedInvoice';
  deadlineAt: string; // UTC ISO instant enforced by the coordinator.
  policyVersion: string;
  contextVersion: string; // Changes when selection/data/consent changes.
  allowedCapabilities: readonly []; // This example requires no tool calls.
  locale: 'en-IN';
  payload: { invoice: SelectedInvoiceProjection };
}

type ExplainInvoiceResponse =
  | {
      contractVersion: ContractVersion;
      requestId: string;
      contextVersion: string;
      outcome: 'suggestion';
      explanation: string;
      sourceRefs: readonly string[]; // Only supplied recordRefs are accepted.
    }
  | {
      contractVersion: ContractVersion;
      requestId: string;
      contextVersion: string;
      outcome: 'cannotAnswer';
      reason: 'insufficientContext' | 'unsupportedRequest';
    };

interface ProviderAdapter {
  explainInvoice(
    request: ExplainInvoiceRequest,
    options: { signal: AbortSignal },
  ): Promise<unknown>; // The coordinator validates before use.
}
```

For example, an invoice projection may contain `{"recordRef":"selected-1","revision":1,"totalPaise":"10500","receivedPaise":"5000","balancePaise":"5500"}`. It contains no customer name, address, phone, notes, database path, or complete ledger. Explanations must remain attached to these supplied figures and source reference; discard contradictory or unsupported claims. A schema-valid sentence is still untrusted content and must be rendered as text, never executable HTML or a command.

If a separately approved use case needs read capabilities, define a discriminated request such as `readSelectedInvoice` with an opaque `recordRef`, an explicit field projection, and a fixed limit. Validate the grant and reference before returning a bounded DTO. Do not extend the interface with `executeSql`, `invoke`, `saveInvoice`, or an unrestricted operation name. Draft suggestions would require a separate versioned schema, explicit unresolved fields, and the ordinary form/review path; the example above does not provide that capability.

## Data minimization and configuration

AI must be optional and off by default. Enabling a future remote adapter requires separate approval for the provider, destination, data sent, retention, cost, and credentials. Explain what leaves the device before the user opts in; allow disabling and revoking the connection. Do not activate network access or request secrets merely because this blueprint exists.

Send only fields required for the requested operation. Prefer totals and opaque references over names and free text. Redact phone numbers, addresses, identifiers, notes, payment references, and other personal/business information unless the specific approved task needs them and the user has knowingly selected them. Preserve Unicode in selected customer data; data minimization is not transliteration. Do not upload the database, complete customer list, history, backups, audit payloads, or environment configuration.

Keep provider credentials outside source, frontend bundles, SQLite business records, prompts, and logs. A future remote adapter must use an approved secure native credential path and a narrowly allowed destination; it must not expose a key to React. Define prompt/output retention explicitly, default to no content logging or persistent cache, and offer deletion for any approved retained content. Diagnostic records should contain only request identity, duration, adapter/schema/policy versions, and sanitized error categories; even record references can be sensitive and need bounded retention.

## Cancellation, failure, and compatibility

- Enforce a bounded deadline and output/token/byte limits outside the model. Abort the provider request when the user cancels, disables AI, changes the relevant selection, or closes the task. Invalidate the request identity/context version and discard late responses even if transport cancellation fails.
- A timeout/cancellation/provider error leaves editor contents and stored records untouched and releases busy state. Display a concise retryable status. Avoid retries without bounds; retries must retain a correlation ID and never include a business mutation.
- Validate version, operation, request/context identity, allowed fields, lengths, identifiers, numeric strings, enums, references, and content structure. Reject unknown versions, extra fields, tool requests, numeric money, malformed responses, and stale revisions. Fail closed without applying partial output.
- Version schemas and policy separately from adapter/model revisions. Keep the request/response schema stable across providers. An unsupported contract must produce an explicit compatibility error rather than an unchecked cast or guessed conversion.
- Before applying a reviewed proposal, reread required master/current invoice state and run deterministic Rust validation. Any changed context requires a new preview and user approval; an earlier approval cannot authorize a different suggestion or stale write.

## Required evidence before an implementation is accepted

Use deterministic fake adapters and synthetic records to verify disabled/offline behavior, schema rejection, prompt-injection text, bounded read grants, redaction, timeout/cancellation, late responses, stale revisions, provider failure, and explicit approval boundaries. Verify that none of these scenarios writes a business record or clears a draft. Show that normal billing still works with no provider configuration or network connection.

If a provider is later selected, document its data/credential handling and validate the real transport separately. A fake-adapter pass must not be described as real-provider integration, and an explanation feature must not be described as financial validation, accounting advice, GST compliance, or an autonomous billing agent.
