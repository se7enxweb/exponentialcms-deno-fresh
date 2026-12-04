# Caching and purge tags

**What this is.** How `@exponentialcms/deno-fresh` tags your Fresh pages for a CDN, the exact rules it follows, and how
the webhook route purges them when content changes. **When to use it.** Any Fresh site behind a CDN (Cloudflare,
Fastly, Netlify, Akamai) or a proxy that purges by tag.

Quick example, a cached page and its purge:

```ts
// routes/news.tsx: cached for 10 minutes, tagged with what it shows
export const handler = define.handlers({
  async GET(ctx) {
    const data = await ctx.state.exponential.query<{ node: { name: string } | null }>('{ node(urlAlias: "news") { name } }');
    return new Response(data.node?.name ?? '', { headers: { 'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=60' } });
  },
});
```

```ts
// routes/api/revalidate.ts: purges the tags of each change
import { webhookHandler } from '@exponentialcms/deno-fresh';

export const handler = define.handlers(webhookHandler({
  secret: Deno.env.get('EXPONENTIAL_WEBHOOK_SECRET') ?? 'set-me',
  invalidate: (tags) => cdn.purgeTags(tags),
}));
```

## How tags get onto a page

1. Every answer of Exponential names the purge tags of what it shows (`X-Exponential-Cache-Tags`): `c312` (the
   object), `l868` (its location), `pl556` (its parent), `ez-all` and more. The table is in
   [exponential-background.md](exponential-background.md#cache-tags).
2. `ctx.state.exponential.query()` notes the tags of every answer in a set for this request
   (`ctx.state.exponential.cacheTags`).
3. After the route answered, the middleware writes the set into the CDN's tag header of the response.

A page that shows the article and a menu carries both answers' tags: a change of either purges the page.

## The rules (those of `applyCacheTags` of the client)

| The response | Result |
|---|---|
| 2xx, public, no `Set-Cookie` | tags merged into the tag header (with tags the route set itself) |
| not 2xx | untouched |
| `Cache-Control` with `private` or `no-store` | no tags; every CDN cache header and tag header removed |
| sets a cookie | made private: `private, no-store`, no CDN headers, `Vary: Cookie` |
| the request had the preview cookie | made private, whatever the route set |
| tags over 16 000 characters | no tags, no CDN cache headers, `Cache-Control: no-store` (or `overflowCacheControl`) |
| no query ran through `ctx.state` | untouched |

The middleware never makes a response more public than the route made it. **Set `Cache-Control` in the route**: a
response with none is tagged but the CDN decides by its own defaults whether to keep it.

## Choosing lifetimes

| Content | `Cache-Control` | Why |
|---|---|---|
| articles, pages | `public, s-maxage=86400, stale-while-revalidate=60` | purges keep it fresh; the long lifetime is a fallback |
| lists, front pages | `public, s-maxage=600` | they change with any new child; `pl<parent>` purges them, but searches do not |
| search results | `public, s-maxage=60` or `private` | a search (`dq`) can change with any content |
| previews, signed-in pages | `private, no-store` | never in a shared cache |

Always keep a finite lifetime: a missed webhook must not mean stale forever.

## Purging

`webhookHandler` hands `invalidate` the tags of each event: `c<object>`, `l<node>`, `pl<parent>` and `l<parent>`
(old and new parent of a move), or `ez-all` for a cache clear. Your `invalidate` calls the CDN:

| CDN | Purge by tag |
|---|---|
| Cloudflare | `POST /zones/<zone>/purge_cache` with `{ "tags": [...] }` (Enterprise), or `cloudflarePurgeTags` of `@exponentialcms/edge` |
| Fastly | `POST /service/<id>/purge` with `Surrogate-Key: <tags>` |
| Netlify | `purgeCache({ tags })` of `@netlify/functions` |
| Akamai | the Fast Purge API by cache tag |

Make `invalidate` throw when the CDN refuses: the handler then answers 500 and Exponential delivers the event again.

## Prefixes: several sites in one CDN zone

```ts
import { exponentialMiddleware, webhookHandler } from '@exponentialcms/deno-fresh';

export const middleware = exponentialMiddleware({ client, cdn: 'cloudflare', prefix: 'blog-' });
export const revalidate = webhookHandler({ secret: 'set-me', invalidate: (tags) => cdn.purgeTags(tags), tagPrefix: 'blog-' });
```

The middleware's `prefix` and the webhook's `tagPrefix` must be the same, or purges miss.

## Overflow

A page that shows hundreds of objects may name more tags than one header carries (16 000 characters, and Akamai
allows 128 characters per tag). Tags are never cut, since a CDN that reads part of a header misses purges: the page
gets no tags and `no-store`, or your `overflowCacheControl` (`'public, max-age=60'` if a minute of staleness is fine).
Split such pages, or show fewer items per page.

## What is not purged by tags

- Queries made with the client directly (not through `ctx.state.exponential.query`) add no tags.
- Content shown through a search, or through a relation the event does not name.
- Static assets and islands' own requests from the browser.

Give such pages short lifetimes.
