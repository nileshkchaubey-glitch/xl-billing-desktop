import { expect, type APIRequestContext } from '@playwright/test';

/** Test fixtures only. Replay an ambiguous reset only when Rust owns a key. */
export async function scaleCommand<T>(
  request: APIRequestContext,
  name: string,
  args: Record<string, unknown> = {},
  endpoint = '/__test/command',
): Promise<T> {
  const input = args.input;
  const replaySafe =
    name === 'create_invoice' &&
    typeof input === 'object' &&
    input !== null &&
    'idempotencyKey' in input &&
    typeof input.idempotencyKey === 'string' &&
    input.idempotencyKey.length > 0;
  const response = await request.post(endpoint, {
    data: { command: name, args },
    // Playwright retries ECONNRESET only, preserving this exact payload/key.
    // Do not retry master creation, HTTP errors, or an exhausted second reset.
    maxRetries: replaySafe ? 1 : 0,
  });
  try {
    const payload = (await response.json()) as { result: T; error?: string };
    expect(response.ok(), payload.error).toBe(true);
    return payload.result;
  } finally {
    await response.dispose();
  }
}
