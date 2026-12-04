# Guide: Exponential with Fresh 2 on Deno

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
export default define.middleware(exponentialMiddleware({ client, cdn: 'cloudflare' }));
```

For each request it:

1. reads the preview cookie (`exp_preview`, or `previewCookie`);
2. puts `{ query, cacheTags, preview }` on `ctx.state.exponential` (`stateKey` changes the key);
3. runs the route (`ctx.next()`);
4. writes the tags that `query` collected on the response, in the tag header of the CDN (`cdn`: `exponential` by
   default, `cloudflare`, `fastly`, `netlify`, `akamai`), joined with tags the route set itself.

A response that is private or no-store gets no tags; tags that do not fit into one header give no tag header and
`Cache-Control: public, max-age=60` (`fallbackMaxAge`). An immutable response (a fetch answer passed through) is
copied with the new headers. Put the middleware in the `_middleware.ts` of the routes that render content, so the
tags reach the pages that used them.

## Queries

```ts
const data = await ctx.state.exponential.query(PAGE, { alias: ctx.params.path }, { previewDocument: PREVIEW });
```

`query` returns the data of the answer and notes its purge tags. Several queries in one request join their tags.
Values go to the API as GraphQL variables only.

## Previews

1. An editor opens `/api/preview?token=<token>&to=/news/a` (the token comes from the mutation `createPreviewToken` of
   `@exponentialcms/write`).
2. `previewHandler({ client })` checks the token with the site, keeps it in an `HttpOnly; SameSite=Lax` cookie
   (10 minutes, `Secure` on https) and redirects to `/news/a`; anything that is not a path of this site goes to `/`.
3. On the following requests `ctx.state.exponential.preview` is true, `query` runs the `previewDocument` with the
   variables plus `token`, and the response is `private, no-store` without tags or CDN cache headers.
4. `previewExitHandler()` drops the cookie.

## Revalidation via webhooks

In the admin of Exponential, add a webhook end point with `Payload=event` pointing to `/api/revalidate`.

```ts
export const handler = define.handlers(webhookHandler({ secret: Deno.env.get('EXPONENTIAL_WEBHOOK_SECRET')!, invalidate }));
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
