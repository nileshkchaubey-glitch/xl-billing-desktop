import { expect, type APIRequestContext, type Page } from '@playwright/test';
import type {
  Business,
  InvoiceInput,
  Item,
  Party,
} from '../../packages/contracts';
import {
  SYNTHETIC_BUSINESS,
  SYNTHETIC_ITEMS,
  SYNTHETIC_PARTY,
} from '../fixtures/synthetic';

export async function backendCommand<T>(
  request: APIRequestContext,
  command: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const response = await request.post('/__test/command', {
    data: { command, args },
  });
  const body = (await response.json()) as { result?: T; error?: string };
  expect(body.error, `${command} failed`).toBeUndefined();
  expect(response.ok()).toBe(true);
  return body.result as T;
}

export async function seedMasters(request: APIRequestContext) {
  const business = await backendCommand<Business>(request, 'save_business', {
    input: SYNTHETIC_BUSINESS,
  });
  const party = await backendCommand<Party>(request, 'create_party', {
    input: SYNTHETIC_PARTY,
  });
  const items: Item[] = [];
  for (const input of SYNTHETIC_ITEMS)
    items.push(await backendCommand<Item>(request, 'create_item', { input }));
  return { business, party, items };
}

export function syntheticInvoice(
  party: Party,
  item: Item,
  key: string,
  lineCount = 1,
): InvoiceInput {
  return {
    idempotencyKey: key,
    partyId: party.id,
    invoiceDate: '2026-10-15',
    dueDate: null,
    notes: 'Synthetic QA invoice. Not business data.',
    lines: Array.from({ length: lineCount }, () => ({
      itemId: item.id,
      packs: '',
      qty: '25',
      ratePaise: '420',
    })),
    discount: { kind: 'AMOUNT', value: '0' },
    receivedPaise: '0',
    paymentMethod: 'Cash',
  };
}

export async function assertNoSeriousAccessibilityIssues(page: Page) {
  const { default: AxeBuilder } = await import('@axe-core/playwright');
  const result = await new AxeBuilder({ page }).analyze();
  const serious = result.violations
    .filter((violation) =>
      ['serious', 'critical'].includes(violation.impact || ''),
    )
    .map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      nodes: violation.nodes.map((node) => ({
        target: node.target,
        summary: node.failureSummary,
      })),
    }));
  expect(serious).toEqual([]);
}
