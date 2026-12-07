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
  assert.equal(immutable.headers.get('Cache-Tag'), null, 'a non-2xx response is not tagged');
  const draftRedirect = await run(mw, { cookie: 'exp_preview=t' }, async () => Response.redirect('https://www.example.com/b', 302));
  assert.equal(draftRedirect.status, 302);
  assert.equal(draftRedirect.headers.get('Cache-Control'), 'private, no-store', 'a copy of an immutable response is made private');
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

test('too many tags: no tag header, no CDN cache header, no-store; a bad prefix fails at once', async () => {
  const { client } = siteClient();
  const mw = exponentialMiddleware({ client, cdn: 'cloudflare' });
  const response = await run(mw, {}, async (s) => {
    await s.query(PAGE, { alias: 'many' });
    return new Response('x', { headers: { 'Cache-Control': 'public, max-age=600', 'CDN-Cache-Control': 'max-age=3600' } });
  });
  assert.equal(response.headers.get('Cache-Tag'), null);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(response.headers.get('CDN-Cache-Control'), null);
  const optIn = await run(exponentialMiddleware({ client, cdn: 'cloudflare', overflowCacheControl: 'public, max-age=10' }), {}, async (s) => {
    await s.query(PAGE, { alias: 'many' });
    return new Response('x');
  });
  assert.equal(optIn.headers.get('Cache-Control'), 'public, max-age=10');
  assert.throws(() => exponentialMiddleware({ client, prefix: 'bad prefix' }), TypeError);
});

test('non-2xx and cookie-setting responses are not tagged; previews drop every CDN header', async () => {
  const { client } = siteClient();
  const mw = exponentialMiddleware({ client, cdn: 'cloudflare' });
  const missing = await run(mw, {}, async (s) => {
    await s.query(PAGE, { alias: 'a' });
    return new Response('not found', { status: 404 });
  });
  assert.equal(missing.headers.get('Cache-Tag'), null);
  const cookie = await run(mw, {}, async (s) => {
    await s.query(PAGE, { alias: 'a' });
    return new Response('x', { headers: { 'Set-Cookie': 'cart=1', 'Cache-Control': 'public, max-age=60', 'CDN-Cache-Control': 'max-age=60' } });
  });
  assert.equal(cookie.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(cookie.headers.get('Cache-Tag'), null);
  assert.equal(cookie.headers.get('CDN-Cache-Control'), null);
  const names = ['CDN-Cache-Control', 'Cloudflare-CDN-Cache-Control', 'Vercel-CDN-Cache-Control', 'Netlify-CDN-Cache-Control', 'Surrogate-Control', 'Edge-Control', 'X-Accel-Expires'];
  const preview = await run(mw, { cookie: 'exp_preview=t' }, async () => new Response('x', { headers: Object.fromEntries(names.map((n) => [n, '600'])) }));
  for (const name of names) assert.equal(preview.headers.get(name), null, name);
  assert.equal(preview.headers.get('Vary'), 'Cookie');
});

test('two middlewares with their own stateKey keep their own tags', async () => {
  const { client } = siteClient();
  const outer = exponentialMiddleware({ client, cdn: 'cloudflare', stateKey: 'a' });
  const inner = exponentialMiddleware({ client, cdn: 'fastly', stateKey: 'b' });
  const ctx: FreshContextLike<{ a?: ExponentialState; b?: ExponentialState }> = {
    req: new Request('https://x/'),
    state: {},
    next: async () =>
      inner({
        req: ctx.req,
        state: ctx.state,
        next: async () => {
          await ctx.state.a?.query(PAGE, { alias: 'a' });
          await ctx.state.b?.query(PAGE, { alias: 'slow' });
          return new Response('x');
        },
      }),
  };
  const response = await outer(ctx);
  assert.equal(response.headers.get('Cache-Tag'), 'ez-all,c2');
  assert.equal(response.headers.get('Surrogate-Key'), 'ez-all c1');
});

test('webhookHandler, previewHandler, previewExitHandler', async () => {
  const dropped: string[] = [];
  const { POST } = webhookHandler({ secret: 's', invalidate: (tags) => void dropped.push(...tags), limitBytes: 500 });
  const body = JSON.stringify({ data: { contentEvent: { id: '1', time: 't', event: 'publish', objectId: 3, nodeIds: [4] } }, extensions: {} });
  const ts = String(Math.floor(Date.now() / 1000));
  const req = async (b: string, secret: string) =>
    new Request('https://x/api/revalidate', { method: 'POST', body: b, headers: { 'X-Exponential-Timestamp': ts, 'X-Exponential-Signature': await signWebhook(secret, ts, b) } });
  assert.equal((await POST({ req: await req(body, 's') })).status, 204);
  assert.deepEqual(dropped, ['c3', 'l4', 'dq']);
  assert.equal((await POST({ req: await req(body, 'x') })).status, 401);
  const get = await POST({ req: new Request('https://x/') });
  assert.equal(get.status, 405);
  assert.equal(get.headers.get('Allow'), 'POST');
  for (const bad of [Number.NaN, 0, -1]) {
    assert.throws(() => webhookHandler({ secret: 's', invalidate: () => undefined, limitBytes: bad }), TypeError);
  }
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
