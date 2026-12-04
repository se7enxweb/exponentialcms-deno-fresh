// A request with the preview cookie reads the draft through previewDocument and gets a private response.
import assert from 'node:assert/strict';
import { createClient } from '@exponentialcms/client';
import { exponentialMiddleware, type ExponentialState } from '@exponentialcms/deno-fresh';
import { mockSite, show } from '../_mock/site.js';
import { html, serve } from '../_mock/fresh.js';

const site = mockSite({
  operations: {
    Page: () => ({ data: { node: { name: 'Published title' } }, cacheTags: ['c312', 'l868'] }),
    Draft: (request) => ({ data: { preview: { name: `Draft title (token ${String(request.variables?.['token'])})` } } }),
  },
});
const client = createClient({ url: 'https://cms.example.com', fetch: site.fetch });
const middleware = exponentialMiddleware({ client, cdn: 'cloudflare' });

const PAGE = 'query Page($alias: String!) { node(urlAlias: $alias) { name } }';
const DRAFT = 'query Draft($alias: String!, $token: String!) { preview(token: $token) { name } }';
type Page = { node?: { name: string } | null; preview?: { name: string } | null };

async function render(cookie?: string): Promise<{ response: Response; state: ExponentialState }> {
  let seen: ExponentialState | undefined;
  const response = await serve(
    new Request('https://www.example.com/news', cookie ? { headers: { Cookie: cookie } } : {}),
    [middleware],
    async (ctx) => {
      const state = (ctx.state as { exponential: ExponentialState }).exponential;
      seen = state;
      const data = await state.query<Page>(PAGE, { alias: 'news' }, { previewDocument: DRAFT });
      return html(`<h1>${(data.preview ?? data.node)?.name ?? ''}</h1>`, { headers: { 'CDN-Cache-Control': 'max-age=600', 'Cache-Tag': 'route-tag' } });
    },
  );
  assert.ok(seen);
  return { response, state: seen };
}

// no cookie: the published page, public and tagged
const published = await render();
assert.equal(await published.response.text(), '<h1>Published title</h1>');
assert.equal(published.state.preview, false);
assert.equal(published.response.headers.get('Cache-Tag'), 'route-tag,c312,l868');

// the preview cookie: the draft, with the token as a GraphQL variable, and a private response
const draft = await render('exp_preview=exp1.abc');
show(await draft.response.clone().text(), draft.response.headers.get('Cache-Control'));
assert.equal(await draft.response.text(), '<h1>Draft title (token exp1.abc)</h1>');
assert.equal(draft.state.preview, true);
assert.equal(draft.state.cacheTags.size, 0);
assert.equal(draft.response.headers.get('Cache-Control'), 'private, no-store');
assert.equal(draft.response.headers.get('Cache-Tag'), null);
assert.equal(draft.response.headers.get('CDN-Cache-Control'), null);
assert.equal(draft.response.headers.get('Vary'), 'Cookie');
assert.equal(site.requests.at(-1)?.variables?.['token'], 'exp1.abc');

// a malformed cookie value is never sent to the API: the published query runs, and the response is still private
const odd = await render('exp_preview=<script>');
assert.equal(await odd.response.text(), '<h1>Published title</h1>');
assert.equal(odd.response.headers.get('Cache-Control'), 'private, no-store');
