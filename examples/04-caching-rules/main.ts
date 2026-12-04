// The rules the middleware tags by: non-2xx, private, Set-Cookie, overflow, immutable responses, no queries.
import assert from 'node:assert/strict';
import { createClient } from '@exponentialcms/client';
import { exponentialMiddleware, type ExponentialState } from '@exponentialcms/deno-fresh';
import { mockSite, show } from '../_mock/site.js';
import { html, serve } from '../_mock/fresh.js';

const many = Array.from({ length: 4000 }, (_, i) => `c${i}`);
const site = mockSite({
  operations: {
    Small: () => ({ data: { ok: true }, cacheTags: ['c1', 'l2'] }),
    Huge: () => ({ data: { ok: true }, cacheTags: many }),
  },
});
const client = createClient({ url: 'https://cms.example.com', fetch: site.fetch });
const middleware = exponentialMiddleware({ client, cdn: 'cloudflare' });
const relaxed = exponentialMiddleware({ client, cdn: 'cloudflare', overflowCacheControl: 'public, max-age=60' });

async function page(query: string, response: () => Response, mw = middleware): Promise<Response> {
  return serve(new Request('https://www.example.com/'), [mw], async (ctx) => {
    await (ctx.state as { exponential: ExponentialState }).exponential.query(query);
    return response();
  });
}

// a 404 is not tagged
const missing = await page('query Small { ok }', () => html('Not found', { status: 404 }));
assert.equal(missing.headers.get('Cache-Tag'), null);

// a private response gets no tags and loses its CDN cache headers
const personal = await page('query Small { ok }', () => new Response('hi', { headers: { 'Cache-Control': 'private', 'CDN-Cache-Control': 'max-age=60' } }));
assert.equal(personal.headers.get('Cache-Tag'), null);
assert.equal(personal.headers.get('CDN-Cache-Control'), null);

// a response that sets a cookie is made private
const login = await page('query Small { ok }', () => html('welcome', { headers: { 'Set-Cookie': 'session=1' } }));
assert.equal(login.headers.get('Cache-Control'), 'private, no-store');

// tags that do not fit one header: no tags, no-store (or your overflowCacheControl)
const huge = await page('query Huge { ok }', () => html('big'));
assert.equal(huge.headers.get('Cache-Tag'), null);
assert.equal(huge.headers.get('Cache-Control'), 'no-store');
const hugeRelaxed = await page('query Huge { ok }', () => html('big'), relaxed);
assert.equal(hugeRelaxed.headers.get('Cache-Control'), 'public, max-age=60');

// a redirect is not 2xx: left alone
const redirect = await page('query Small { ok }', () => Response.redirect('https://www.example.com/elsewhere', 302));
assert.equal(redirect.status, 302);
assert.equal(redirect.headers.get('Cache-Tag'), null);

// a fetch answer passed through has immutable headers: the middleware answers a copy that carries the tags
const upstream = await fetch('data:text/html,from%20upstream');
assert.throws(() => upstream.headers.set('X-Test', '1'), TypeError);
const copied = await page('query Small { ok }', () => upstream);
show(copied.headers.get('Cache-Tag'), await copied.clone().text());
assert.equal(copied.headers.get('Cache-Tag'), 'c1,l2');
assert.equal(await copied.text(), 'from upstream');

// a route that ran no query through ctx.state: the response is returned unchanged
const untouched = await serve(new Request('https://www.example.com/'), [middleware], () => html('static'));
assert.equal(untouched.headers.get('Cache-Tag'), null);
assert.equal(untouched.headers.get('Cache-Control'), 'public, s-maxage=300');
