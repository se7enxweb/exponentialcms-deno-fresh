# Guide: Exponential with Fresh 2 on Deno

**What this is.** The whole package on one page: setup, the middleware, queries, previews and revalidation, with
links to the deep dives. **When to use it.** A quick tour, or a reminder of how the pieces fit.

Quick example: see [getting-started.md](getting-started.md) for the same in six steps.

## Setup

Add both packages to the import map of `deno.json` (`npm:` specifiers), and give the state of your app the type of
the middleware's state:

```ts
// utils.ts
import { createDefine } from 'fresh';
import type { ExponentialState } from '@exponentialcms/deno-fresh';

export interface State {
  exponential: ExponentialState;
}
export const define = createDefine<State>();
```

One client per site and siteaccess, read from the environment (`deno run --allow-env --allow-net`):

```ts
import { createClient } from '@exponentialcms/client';
export const client = createClient({ url: Deno.env.get('EXPONENTIAL_URL')!, siteaccess: 'site' });
```

Pages that a CDN caches should be rendered with an anonymous client.

## The middleware

```ts
// routes/_middleware.ts
import { exponentialMiddleware } from '@exponentialcms/deno-fresh';

export default define.middleware(exponentialMiddleware({ client, cdn: 'cloudflare' }));
```

For each request it:

1. reads the preview cookie (`exp_preview`, or `previewCookie`);
2. puts `{ query, cacheTags, preview }` on `ctx.state.exponential` (`stateKey` changes the key; two middlewares with
   the same key clash, the inner one replaces the outer one's state and the outer one writes no tags, so give each
   its own key);
3. runs the route (`ctx.next()`);
4. writes the tags that `query` collected on the response, in the tag header of the CDN (`cdn`: `exponential` by
   default, `cloudflare`, `fastly`, `netlify`, `akamai`), joined with tags the route set itself.

The rules are those of `applyCacheTags` of the client: a response that is private or no-store gets no tags and loses
its CDN cache headers; a response that sets a cookie is made private; a non-2xx response (a redirect, a 404) is not
tagged; tags that do not fit into one header give no tag header, no CDN cache header and `Cache-Control: no-store`
(`overflowCacheControl: 'public, max-age=60'` opts in to a short public lifetime, if a minute of stale content is
acceptable). An immutable response (a fetch answer passed through) is
copied with the new headers. Put the middleware in the `_middleware.ts` of the routes that render content, so the
tags reach the pages that used them.

## Queries

```ts
const PAGE = 'query Page($alias: String!) { node(urlAlias: $alias) { name } }';
const PREVIEW = 'query Draft($alias: String!, $token: String!) { preview(token: $token) { name } }';

export const handler = define.handlers({
  async GET(ctx) {
    const data = await ctx.state.exponential.query(PAGE, { alias: ctx.params['path'] ?? '' }, { previewDocument: PREVIEW });
    return Response.json(data);
  },
});
```

`query` returns the data of the answer and notes its purge tags. Several queries in one request join their tags.
Values go to the API as GraphQL variables only.

## Previews

1. An editor opens `/api/preview?token=<token>&to=/news/a` (the token comes from the mutation `createPreviewToken` of
   `@exponentialcms/write`).
2. `previewHandler({ client })` checks the token with the site, keeps it in an `HttpOnly; SameSite=Lax` cookie
   (10 minutes, `Secure` on https) and redirects to `/news/a`; anything that is not a path of this site goes to `/`.
3. On the following requests `ctx.state.exponential.preview` is true, `query` runs the `previewDocument` with the
   variables plus `token`, and the response is made private (`makePrivate`): `private, no-store`, no tags, no CDN
   cache header, `Vary: Cookie`.
4. `previewExitHandler()` drops the cookie.

## Revalidation via webhooks

In the admin of Exponential, add a webhook end point with `Payload=event` pointing to `/api/revalidate`.

```ts
import { webhookHandler } from '@exponentialcms/deno-fresh';

export const handler = define.handlers(webhookHandler({
  secret: Deno.env.get('EXPONENTIAL_WEBHOOK_SECRET') ?? 'set-me',
  invalidate: (tags) => cdn.purgeTags(tags),
}));
```

The handler reads the body raw (1 MB by default, `limitBytes`; 413 beyond), checks signature and timestamp (401),
drops a repeated delivery and calls `invalidate` with the tags of the event (`c<object>`, `l<node>`, `pl<parent>`,
`ez-all`). On Deno Deploy behind Cloudflare, `cloudflarePurgeTags` of `@exponentialcms/edge` is a ready `invalidate`.

## Troubleshooting

- **`ctx.state.exponential` is undefined.** The route is not below the `_middleware.ts` that installs it.
- **No tag header.** No query ran through `ctx.state.exponential.query` (a direct `client.request` is not noted), or
  the response is private.
- **500 "the request body was read before the webhook handler".** A middleware read the body of this route.
- **Every webhook answers 401.** Wrong secret, or the clock is off by more than 5 minutes.
