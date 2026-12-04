import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient, signWebhook } from '@exponentialcms/client';
import { exponentialMiddleware, previewExitHandler, previewHandler, webhookHandler, type ExponentialState, type FreshContextLike } from '../src/index.js';

function siteClient() {
  const calls: { query: string; variables: Record<string, unknown> }[] = [];
  const client = createClient({
    url: 'https://cms.example.com',
    retry: false,
    fetch: async (_url, init) => {
      const body = JSON.parse(String(init.body)) as { query: string; variables?: { alias?: string } & Record<string, unknown> };
      calls.push({ query: body.query, variables: body.variables ?? {} });
      const alias = body.variables?.alias ?? '';
      await new Promise((resolve) => setTimeout(resolve, alias === 'slow' ? 20 : 1));
      return new Response(JSON.stringify({ data: { node: { name: body.query.includes('preview') ? 'draft' : alias } } }), {
        headers: { 'Content-Type': 'application/json', 'X-Exponential-Cache-Tags': alias === 'many' ? Array.from({ length: 3000 }, (_, i) => `c${i}`).join(' ') : alias === 'slow' ? 'ez-all c1' : 'ez-all c2' },
      });
    },
  });
  return { client, calls };
}

const PAGE = 'query ($alias: String!) { node(urlAlias: $alias) { name } }';
const PREVIEW = 'query ($alias: String!, $token: String!) { preview(token: $token) { name } }';

/** A fake FreshContext: the middleware runs, then the "route" reads state and renders. */
function run(
  middleware: ReturnType<typeof exponentialMiddleware>,
  init: { url?: string; cookie?: string },
  route: (state: ExponentialState) => Promise<Response>,
) {
  const headers: Record<string, string> = init.cookie ? { Cookie: init.cookie } : {};
  const ctx: FreshContextLike<{ exponential?: ExponentialState }> = {
    req: new Request(init.url ?? 'https://www.example.com/', { headers }),
    state: {},
    next: async () => route(ctx.state.exponential as ExponentialState),
  };
  return middleware(ctx);
}

test('the middleware puts query on ctx.state and tags the response with every answer', async () => {
  const { client } = siteClient();
  const mw = exponentialMiddleware({ client, cdn: 'cloudflare' });
  const response = await run(mw, {}, async (state) => {
    assert.equal(state.preview, false);
    const a = await state.query<{ node: { name: string } }>(PAGE, { alias: 'a' });
    const b = await state.query<{ node: { name: string } }>(PAGE, { alias: 'slow' });
    assert.equal(a.node.name, 'a');
    assert.equal(b.node.name, 'slow');
    assert.deepEqual([...state.cacheTags].sort(), ['c1', 'c2', 'ez-all']);
    return new Response('<html></html>', { headers: { 'Cache-Tag': 'layout' } });
  });
  assert.equal(response.headers.get('Cache-Tag'), 'layout,ez-all,c2,c1');
  const none = await run(mw, {}, async () => new Response('no queries'));
  assert.equal(none.headers.get('Cache-Tag'), null);
  const priv = await run(mw, {}, async (s) => {
    await s.query(PAGE, { alias: 'a' });
    return new Response('x', { headers: { 'Cache-Control': 'private, max-age=0' } });
  });
  assert.equal(priv.headers.get('Cache-Tag'), null);
  const immutable = await run(mw, {}, async (s) => {
    await s.query(PAGE, { alias: 'a' });
    return Response.redirect('https://www.example.com/b', 302);
  });
  assert.equal(immutable.status, 302);
  assert.equal(immutable.headers.get('Cache-Tag'), 'ez-all,c2', 'a copy of an immutable response carries the tags');
});

test('two requests at once keep their own tags', async () => {
  const { client } = siteClient();
  const mw = exponentialMiddleware({ client, cdn: 'fastly', prefix: 's_' });
  const [slow, fast] = await Promise.all([
    run(mw, {}, async (s) => {
      await s.query(PAGE, { alias: 'slow' });
      return new Response('slow');
    }),
    run(mw, {}, async (s) => {
      await s.query(PAGE, { alias: 'fast' });
      return new Response('fast');
    }),
  ]);
  assert.equal(slow.headers.get('Surrogate-Key'), 's_ez-all s_c1');
  assert.equal(fast.headers.get('Surrogate-Key'), 's_ez-all s_c2');
});

test('with the preview cookie: the draft with the token as a variable, private, no tags', async () => {
  const { client, calls } = siteClient();
  const mw = exponentialMiddleware({ client, cdn: 'cloudflare', stateKey: 'exponential' });
  const response = await run(mw, { cookie: 'exp_preview=tok.1' }, async (s) => {
    assert.equal(s.preview, true);
    const data = await s.query<{ node: { name: string } }>(PAGE, { alias: 'a' }, { previewDocument: PREVIEW });
    assert.equal(data.node.name, 'draft');
    await s.query(PAGE, { alias: 'b' });
    assert.equal(s.cacheTags.size, 0);
    return new Response('x', { headers: { 'Cache-Control': 'public, max-age=600', 'Cache-Tag': 'layout', 'CDN-Cache-Control': 'max-age=60' } });
  });
  assert.deepEqual(calls[0]?.variables, { alias: 'a', token: 'tok.1' });
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(response.headers.get('Cache-Tag'), null);
  assert.equal(response.headers.get('CDN-Cache-Control'), null);
  // a malformed token never reaches the API
  await run(mw, { cookie: 'exp_preview=<x>' }, async (s) => {
    await s.query(PAGE, { alias: 'c' }, { previewDocument: PREVIEW });
    return new Response('x');
  });
  assert.equal(calls.at(-1)?.query, PAGE);
});

test('too many tags: a short max-age and no tag header; a bad prefix fails at once', async () => {
  const { client } = siteClient();
  const mw = exponentialMiddleware({ client, cdn: 'cloudflare', fallbackMaxAge: 10 });
  const response = await run(mw, {}, async (s) => {
    await s.query(PAGE, { alias: 'many' });
    return new Response('x', { headers: { 'CDN-Cache-Control': 'max-age=3600' } });
  });
  assert.equal(response.headers.get('Cache-Tag'), null);
  assert.equal(response.headers.get('Cache-Control'), 'public, max-age=10');
  assert.equal(response.headers.get('CDN-Cache-Control'), null);
  assert.throws(() => exponentialMiddleware({ client, prefix: 'bad prefix' }), TypeError);
});

test('webhookHandler, previewHandler, previewExitHandler', async () => {
  const dropped: string[] = [];
  const { POST } = webhookHandler({ secret: 's', invalidate: (tags) => void dropped.push(...tags), limitBytes: 500 });
  const body = JSON.stringify({ data: { contentEvent: { id: '1', time: 't', event: 'publish', objectId: 3, nodeIds: [4] } }, extensions: {} });
  const ts = String(Math.floor(Date.now() / 1000));
  const req = async (b: string, secret: string) =>
    new Request('https://x/api/revalidate', { method: 'POST', body: b, headers: { 'X-Exponential-Timestamp': ts, 'X-Exponential-Signature': await signWebhook(secret, ts, b) } });
  assert.equal((await POST({ req: await req(body, 's') })).status, 204);
  assert.deepEqual(dropped, ['c3', 'l4']);
  assert.equal((await POST({ req: await req(body, 'x') })).status, 401);
  assert.equal((await POST({ req: new Request('https://x/') })).status, 405);
  assert.equal((await POST({ req: await req('x'.repeat(600), 's') })).status, 413);
  const used = await req(body, 's');
  await used.text();
  assert.equal((await POST({ req: used })).status, 500);

  const client = { request: async <T>(_d: string, v?: Record<string, unknown>) => ({ preview: v?.['token'] === 'good' ? { id: 1 } : null }) as T };
  const { GET } = previewHandler({ client });
  const ok = await GET({ req: new Request('https://www.example.com/api/preview?token=good&to=/a') });
  assert.equal(ok.status, 307);
  assert.equal(ok.headers.get('Location'), '/a');
  assert.match(ok.headers.get('Set-Cookie') ?? '', /^exp_preview=good; Path=\/; HttpOnly; SameSite=Lax; Max-Age=600; Secure$/);
  assert.equal((await GET({ req: new Request('https://www.example.com/api/preview?token=good&to=/%5Cevil') })).headers.get('Location'), '/');
  assert.equal((await GET({ req: new Request('https://www.example.com/api/preview?token=bad') })).status, 401);
  const exit = await previewExitHandler().GET({ req: new Request('https://www.example.com/api/preview/exit') });
  assert.match(exit.headers.get('Set-Cookie') ?? '', /Max-Age=0/);
});
