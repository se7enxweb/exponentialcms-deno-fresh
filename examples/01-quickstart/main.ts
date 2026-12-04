// The middleware puts query() on ctx.state; a page runs its query; the response carries the purge tags.
import assert from 'node:assert/strict';
import { createClient } from '@exponentialcms/client';
import { exponentialMiddleware, type ExponentialState } from '@exponentialcms/deno-fresh';
import { mockSite, show } from '../_mock/site.js';
import { html, serve } from '../_mock/fresh.js';

const site = mockSite({
  operations: {
    Page: (request) => ({
      data: { node: { name: request.variables?.['alias'] === 'news' ? 'News' : 'Home' } },
      cacheTags: ['ez-all', 'c312', 'l868', 'pl556'],
    }),
  },
});
const client = createClient({ url: 'https://cms.example.com', siteaccess: 'site', fetch: site.fetch });

// routes/_middleware.ts
const middleware = exponentialMiddleware({ client, cdn: 'cloudflare' });

// routes/[...path].tsx
const PAGE = 'query Page($alias: String!) { node(urlAlias: $alias) { name } }';
const response = await serve<{ exponential: ExponentialState }>(
  new Request('https://www.example.com/news'),
  [middleware],
  async (ctx) => {
    const data = await ctx.state.exponential.query<{ node: { name: string } | null }>(PAGE, { alias: ctx.params['path'] ?? '' });
    return html(`<h1>${data.node?.name ?? 'Not found'}</h1>`);
  },
  { path: 'news' },
);

show(response.status, response.headers.get('Cache-Tag'), await response.clone().text());
assert.equal(await response.text(), '<h1>News</h1>');
assert.equal(response.headers.get('Cache-Tag'), 'ez-all,c312,l868,pl556');
assert.equal(response.headers.get('Cache-Control'), 'public, s-maxage=300');
assert.equal(site.requests[0]?.headers.get('X-Siteaccess'), 'site');
