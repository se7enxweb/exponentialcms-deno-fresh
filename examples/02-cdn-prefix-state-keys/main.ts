// The CDN's tag header, a prefix per site, the state key, two middlewares, and a bad prefix caught at start-up.
import assert from 'node:assert/strict';
import { createClient } from '@exponentialcms/client';
import { exponentialMiddleware, type ExponentialState } from '@exponentialcms/deno-fresh';
import { mockSite, show } from '../_mock/site.js';
import { html, serve } from '../_mock/fresh.js';

const site = mockSite({
  operations: {
    Blog: () => ({ data: { node: { name: 'Blog' } }, cacheTags: ['c1', 'l2'] }),
    Shop: () => ({ data: { node: { name: 'Shop' } }, cacheTags: ['c7', 'l8'] }),
  },
});
const blogClient = createClient({ url: 'https://blog-cms.example.com', fetch: site.fetch });
const shopClient = createClient({ url: 'https://shop-cms.example.com', fetch: site.fetch });

// Fastly's Surrogate-Key, tags prefixed so two sites can share one Fastly service
const fastly = exponentialMiddleware({ client: blogClient, cdn: 'fastly', prefix: 'blog-' });
const one = await serve(new Request('https://www.example.com/'), [fastly], async (ctx) => {
  await (ctx.state as { exponential: ExponentialState }).exponential.query('query Blog { node(id: 2) { name } }');
  return html('ok');
});
assert.equal(one.headers.get('Surrogate-Key'), 'blog-c1 blog-l2');

// Two middlewares on one route need their own state keys; both tag sets end up in the header
type TwoSites = { blog: ExponentialState; shop: ExponentialState };
const blog = exponentialMiddleware({ client: blogClient, cdn: 'cloudflare', stateKey: 'blog' });
const shop = exponentialMiddleware({ client: shopClient, cdn: 'cloudflare', stateKey: 'shop' });
const both = await serve<TwoSites>(new Request('https://www.example.com/'), [blog, shop], async (ctx) => {
  await ctx.state.blog.query('query Blog { node(id: 2) { name } }');
  await ctx.state.shop.query('query Shop { node(id: 2) { name } }');
  assert.deepEqual([...ctx.state.blog.cacheTags], ['c1', 'l2']);
  return html('ok');
});
show(both.headers.get('Cache-Tag'));
assert.deepEqual(both.headers.get('Cache-Tag')?.split(',').sort(), ['c1', 'c7', 'l2', 'l8']);

// the default: the server's own header name, for a proxy that reads it
const plain = exponentialMiddleware({ client: blogClient });
const three = await serve(new Request('https://www.example.com/'), [plain], async (ctx) => {
  await (ctx.state as { exponential: ExponentialState }).exponential.query('query Blog { node(id: 2) { name } }');
  return html('ok');
});
assert.equal(three.headers.get('X-Exponential-Cache-Tags'), 'c1 l2');

// a prefix with other characters fails when the middleware is built, not on the first request
assert.throws(() => exponentialMiddleware({ client: blogClient, prefix: 'blog site:' }), TypeError);
