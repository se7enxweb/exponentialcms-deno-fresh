# Testing with the mock

**What this is.** How to test Fresh routes that use this package without Fresh, without Deno and without a site: a
mock site for the client, a stand-in for Fresh's router, and signed webhook requests. **When to use it.** Unit tests
and CI.

Quick example, the middleware and a route, with a fake context:

```ts
import { createClient, type FetchLike } from '@exponentialcms/client';
import { exponentialMiddleware, type ExponentialState } from '@exponentialcms/deno-fresh';

const fetch: FetchLike = async () =>
  new Response(JSON.stringify({ data: { node: { name: 'News' } } }), { headers: { 'Content-Type': 'application/json', 'X-Exponential-Cache-Tags': 'c1 l2' } });
const middleware = exponentialMiddleware({ client: createClient({ url: 'https://cms.test', fetch }), cdn: 'cloudflare' });

const state = {} as { exponential: ExponentialState };
const response = await middleware({
  req: new Request('https://www.test/news'),
  state,
  next: async () => {
    await state.exponential.query('{ node(urlAlias: "news") { name } }');
    return new Response('ok', { headers: { 'Cache-Control': 'public, s-maxage=60' } });
  },
});
console.log(response.headers.get('Cache-Tag')); // 'c1,l2'
```

## Why it works without Fresh

The package's types are structural: the middleware reads `ctx.req`, `ctx.state` and `ctx.next()`, the handlers read
`ctx.req`. Any object with those fits, so a test builds the context itself and calls the functions directly.

## The helpers of the examples

| File | What it gives you |
|---|---|
| [`examples/_mock/site.ts`](../examples/_mock/site.ts) | `mockSite({ operations })`: a fetch that answers like `/api/graphql`, with cache tags, request ids, errors, records every request |
| [`examples/_mock/fresh.ts`](../examples/_mock/fresh.ts) | `serve(request, middlewares, route, params)`: runs middlewares and a route as Fresh's router does; `html()` |

Copy them into your tests. In Deno, run tests with `deno test`; in Node, with `node --test`.

## What to test

| Behaviour | How |
|---|---|
| a page is tagged | `response.headers.get('Cache-Tag')` |
| a preview is private | send `Cookie: exp_preview=<token>`; expect `private, no-store` and no tag header |
| the draft is read | assert the mock received `previewDocument` with `token` in its variables |
| a 404 is not tagged | return 404 from the route |
| the webhook purges | sign a body with `signWebhook()`, call `webhookHandler(...).POST({ req })`, assert `invalidate` got the tags |
| the webhook refuses | wrong secret (401), old timestamp (401), large body (413), GET (405), read body (500) |

## Testing against a real site

Mocks know only what you told them. Run a few tests against a test site (never production): this repository's
`live.yml` workflow does so daily.
