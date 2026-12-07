// Runtime cases of @exponentialcms/deno-fresh: run by exponentialcms-ci's runtime matrix in Node.js, Bun, Deno and
// workerd against its echo server. Fresh itself is not needed: a Fresh context is { req, state, next() }, and the
// handlers take { req }. They use the built package and nothing but each runtime's own fetch, Request, Response,
// Headers and Web Crypto.
/* global Request, Response, fetch */
import { createClient, signWebhook } from '@exponentialcms/client';
import { exponentialMiddleware, previewExitHandler, previewHandler, webhookHandler } from '../../dist/esm/index.js';

const context = (req, next) => ({ req, state: {}, next });

export default [
  {
    name: 'the middleware queries the site over real HTTP and writes the cache tags on the page',
    async run({ base, assert }) {
      const client = createClient({ url: base, siteaccess: 'site', retry: false });
      const middleware = exponentialMiddleware({ client, cdn: 'cloudflare', prefix: 'rt-' });
      const ctx = context(new Request('https://www.example.com/about'), async () => {
        const data = await ctx.state.exponential.query('query ($id: Int) { node(id: $id) { name } }', { id: 42 });
        assert.equal(data.echo.siteaccess, 'site');
        assert.deepEqual(data.echo.variables, { id: 42 });
        return new Response('<h1>About</h1>', { headers: { 'Content-Type': 'text/html' } });
      });
      const response = await middleware(ctx);
      const tags = response.headers.get('Cache-Tag') ?? '';
      assert.ok(tags.split(',').includes('rt-ez-all'), `Cache-Tag: ${tags}`);
      assert.equal(await response.text(), '<h1>About</h1>');
    },
  },
  {
    name: 'a response with immutable headers (a fetch answer passed through) still gets its tags, on a copy',
    async run({ base, assert }) {
      const client = createClient({ url: base, siteaccess: 'site', retry: false });
      const middleware = exponentialMiddleware({ client });
      const ctx = context(new Request('https://www.example.com/proxied'), async () => {
        await ctx.state.exponential.query('{ ping }');
        return fetch(`${base}/log`);
      });
      const response = await middleware(ctx);
      assert.equal(response.status, 200);
      assert.match(response.headers.get('X-Exponential-Cache-Tags') ?? '', /\bez-all\b/);
      assert.ok(Array.isArray(await response.json()), 'the body of the proxied answer is kept');
    },
  },
  {
    name: 'with the preview cookie the page is private and carries no tags',
    async run({ base, assert }) {
      const client = createClient({ url: base, siteaccess: 'site', retry: false });
      const middleware = exponentialMiddleware({ client });
      const ctx = context(new Request('https://www.example.com/draft', { headers: { Cookie: 'exp_preview=exp1.token' } }), async () => {
        assert.equal(ctx.state.exponential.preview, true);
        await ctx.state.exponential.query('{ ping }');
        return new Response('draft', { headers: { 'Cache-Control': 'public, s-maxage=600' } });
      });
      const response = await middleware(ctx);
      assert.equal(response.headers.get('X-Exponential-Cache-Tags'), null);
      assert.match(response.headers.get('Cache-Control') ?? '', /private/);
    },
  },
  {
    name: 'the webhook route verifies the signature with Web Crypto and hands the tags over',
    async run({ assert }) {
      const purged = [];
      const { POST } = webhookHandler({ secret: 'runtime-secret', invalidate: (tags) => void purged.push(...tags) });
      const body = JSON.stringify({ data: { contentEvent: { id: '1', time: 't', event: 'publish', objectId: 3, nodeIds: [4] } }, extensions: { delivery: 'd-1' } });
      const ts = String(Math.floor(Date.now() / 1000));
      const signed = async (secret) =>
        new Request('https://www.example.com/api/revalidate', { method: 'POST', body, headers: { 'X-Exponential-Timestamp': ts, 'X-Exponential-Signature': await signWebhook(secret, ts, body) } });
      assert.equal((await POST({ req: await signed('runtime-secret') })).status, 204);
      assert.deepEqual(purged, ['c3', 'l4', 'dq']);
      assert.equal((await POST({ req: await signed('wrong') })).status, 401);
      assert.equal((await POST({ req: new Request('https://www.example.com/api/revalidate') })).status, 405);
    },
  },
  {
    name: 'the preview routes set and drop the HttpOnly cookie and redirect within the site',
    async run({ assert }) {
      const client = { request: async (_document, variables) => ({ preview: variables?.token === 'good' ? { id: 1 } : null }) };
      const { GET } = previewHandler({ client });
      const entered = await GET({ req: new Request('https://www.example.com/api/preview?token=good&to=/a') });
      assert.equal(entered.status, 307);
      assert.equal(entered.headers.get('Location'), '/a');
      assert.match(entered.headers.get('Set-Cookie') ?? '', /^exp_preview=good; Path=\/; HttpOnly; SameSite=Lax/);
      assert.equal((await GET({ req: new Request('https://www.example.com/api/preview?token=bad') })).status, 401);
      const left = await previewExitHandler().GET({ req: new Request('https://www.example.com/api/preview/exit') });
      assert.match(left.headers.get('Set-Cookie') ?? '', /Max-Age=0/);
    },
  },
];
