// The webhook route: raw body with a size limit, signature check, duplicates, purge, and every refusal.
import assert from 'node:assert/strict';
import { signWebhook } from '@exponentialcms/client';
import { DEFAULT_BODY_LIMIT, webhookHandler } from '@exponentialcms/deno-fresh';
import { show } from '../_mock/site.js';

const secret = 'the-signing-secret';
const purged: string[][] = [];
const { POST } = webhookHandler({ secret, invalidate: (tags) => void purged.push(tags), limitBytes: 64 * 1024 });

async function delivery(body: string, id: string, sign = secret): Promise<Request> {
  const timestamp = String(Math.floor(Date.now() / 1000));
  return new Request('https://www.example.com/api/revalidate', {
    method: 'POST',
    body,
    headers: { 'X-Exponential-Timestamp': timestamp, 'X-Exponential-Signature': await signWebhook(sign, timestamp, body), 'X-Exponential-Delivery': id },
  });
}
const event = JSON.stringify({ data: { contentEvent: { id: 'e1', event: 'publish', time: '2026-12-04T10:00:00Z', objectId: 312, nodeIds: [868], parentNodeIds: [556] } } });

const done = await POST({ req: await delivery(event, 'd1') });
show(done.status, purged);
assert.equal(done.status, 204);
assert.deepEqual(purged[0], ['c312', 'l868', 'pl556', 'l556', 'p556', 'dq']);

assert.equal((await POST({ req: await delivery(event, 'd1') })).status, 200); // the same delivery again
assert.equal((await POST({ req: await delivery(event, 'd2', 'another-secret') })).status, 401);
assert.equal((await POST({ req: await delivery('x'.repeat(65 * 1024), 'd3') })).status, 413);
assert.equal((await POST({ req: new Request('https://www.example.com/api/revalidate') })).status, 405);

// a middleware that read the body first: the signature can no longer be checked
const read = await delivery(event, 'd4');
await read.text();
const tooLate = await POST({ req: read });
assert.equal(tooLate.status, 500);
assert.equal(await tooLate.text(), 'the request body was read before the webhook handler');

assert.equal(DEFAULT_BODY_LIMIT, 1_048_576);
assert.throws(() => webhookHandler({ secret, invalidate: () => undefined, limitBytes: 0 }), TypeError);
assert.throws(() => webhookHandler({ secret: '', invalidate: () => undefined }), TypeError);
