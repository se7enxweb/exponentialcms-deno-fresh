# Rendering: SSR, islands, static pages and Deno Deploy

**What this is.** Where Exponential queries run in a Fresh 2 app (server routes, islands, build time) and how to deploy
it on Deno Deploy or a server. **When to use it.** Deciding where a query belongs, and before deploying.

Quick example, a server-rendered page whose island gets plain data:

```ts
// routes/articles/[alias].tsx
import { page } from 'fresh';

export const handler = define.handlers({
  async GET(ctx) {
    const data = await ctx.state.exponential.query<{ node: { name: string; published: string | null } | null }>(
      'query A($alias: String!) { node(urlAlias: $alias) { name published } }',
      { alias: `articles/${ctx.params['alias'] ?? ''}` },
    );
    if (!data.node) return new Response('Not found', { status: 404 });
    return page({ article: data.node }); // the page passes data.article to an island as props
  },
});
```

## Server rendering (the default)

Fresh renders every route on the server. This package lives there: the middleware runs per request, `query()` runs
your client on the server, and the response leaves with its tags. Islands receive plain data as props; they never need
the client.

| Do | Why |
|---|---|
| run queries in handlers (`define.handlers`) | they run on the server, with the middleware's state |
| pass islands the data they show | islands are serialized into the page; keep secrets out |
| set `Cache-Control` per route | the middleware decides by it |

## Islands that fetch on their own

An island that must fetch after load (a "load more" button) talks to the site from the browser. That needs CORS on the
site and an anonymous client (or a public read key), and those requests are not tagged by this package. Usually
better: a small Fresh API route that runs `ctx.state.exponential.query()` and returns JSON, so the island calls your own
origin and the answer is cacheable and tagged.

```ts
// routes/api/more.ts
export const handler = define.handlers({
  async GET(ctx) {
    const offset = Number(new URL(ctx.req.url).searchParams.get('offset') ?? '0');
    const data = await ctx.state.exponential.query('query M($o: Int!) { children(parentId: 2, offset: $o, limit: 10) { nodes { name url } } }', { o: offset });
    return Response.json(data, { headers: { 'Cache-Control': 'public, s-maxage=300' } });
  },
});
```

## Static pages

Fresh 2 renders on request; pages a CDN keeps for long lifetimes behave like static pages, and purges replace
rebuilds. To pre-render, fetch at build time with the client directly (no middleware runs there), and trigger a new
build from a small webhook route after `verifyWebhook` (never expose an unsigned build hook).

## Deno Deploy (the edge)

A Fresh app on Deno Deploy runs in isolates close to visitors:

- Configuration and secrets come from the project's environment variables (`Deno.env.get`).
- Isolates are short-lived and many: the webhook route's memory of delivery ids lasts only as long as one isolate.
  Duplicates are harmless for purging; for anything else, de-duplicate in Deno KV.
- Deno Deploy's own HTTP cache does not purge by tag; put a CDN with tag purging in front, or purge an application
  cache of your own (Deno KV keyed by tag) in `invalidate`.
- Keep the client's `timeoutMs` small: isolates have request time limits.

## A server of your own

`deno task build` and `deno serve -A _fresh/server.js` (or the entry your Fresh version generates) behind a CDN or
reverse proxy. The proxy must pass `Cookie` (previews) and must not strip the tag header before the CDN reads it.
