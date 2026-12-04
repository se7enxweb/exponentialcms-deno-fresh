# @exponentialcms/deno-fresh

[![CI](https://github.com/se7enxweb/exponentialcms-deno-fresh/actions/workflows/ci.yml/badge.svg)](https://github.com/se7enxweb/exponentialcms-deno-fresh/actions/workflows/ci.yml) [![Live integration](https://github.com/se7enxweb/exponentialcms-deno-fresh/actions/workflows/live.yml/badge.svg)](https://github.com/se7enxweb/exponentialcms-deno-fresh/actions/workflows/live.yml)

[Exponential CMS](https://github.com/se7enxweb/exponential) integration for **Fresh 2** on Deno: a middleware that
puts a `query` function on `ctx.state` and tags every response with the purge tags of the answers it used, the webhook
handler that drops cached pages on content changes, and the draft preview handlers, all in the shape of Fresh's
`define.handlers()`. An npm package (ESM and CommonJS, no runtime dependencies, `@exponentialcms/client` is a peer)
that Deno imports with `npm:` specifiers. The types are structural, so Fresh is not a dependency.

> Status: 1.0.0, not published yet. Peer: `@exponentialcms/client` ^1.0.0.

## Install

`deno.json`:

```json
{
  "imports": {
    "@exponentialcms/client": "npm:@exponentialcms/client@^1.0.0",
    "@exponentialcms/deno-fresh": "npm:@exponentialcms/deno-fresh@^1.0.0"
  }
}
```

or `deno add npm:@exponentialcms/client npm:@exponentialcms/deno-fresh`. Without an import map, import
`npm:@exponentialcms/deno-fresh` directly.

## Quick start

```ts
// utils.ts
import { createDefine } from 'fresh';
import type { ExponentialState } from '@exponentialcms/deno-fresh';
export interface State { exponential: ExponentialState }
export const define = createDefine<State>();

// lib/exponential.ts
import { createClient } from '@exponentialcms/client';
export const client = createClient({ url: Deno.env.get('EXPONENTIAL_URL')!, siteaccess: 'site' });

// routes/_middleware.ts
import { exponentialMiddleware } from '@exponentialcms/deno-fresh';
export default define.middleware(exponentialMiddleware({ client, cdn: 'cloudflare' }));

// routes/[...path].tsx
import { page } from 'fresh';
const PAGE = 'query ($alias: String!) { node(urlAlias: $alias) { name } }';
const PREVIEW = 'query ($alias: String!, $token: String!) { preview(token: $token) { name } }';

export const handler = define.handlers({
  async GET(ctx) {
    const data = await ctx.state.exponential.query(PAGE, { alias: ctx.params.path }, { previewDocument: PREVIEW });
    return page({ data });
  },
});

// routes/api/revalidate.ts
import { webhookHandler } from '@exponentialcms/deno-fresh';
export const handler = define.handlers(webhookHandler({
  secret: Deno.env.get('EXPONENTIAL_WEBHOOK_SECRET')!,
  invalidate: (tags) => cdn.purgeTags(tags),
}));

// routes/api/preview.ts
import { previewHandler } from '@exponentialcms/deno-fresh';
export const handler = define.handlers(previewHandler({ client }));

// routes/api/preview/exit.ts
import { previewExitHandler } from '@exponentialcms/deno-fresh';
export const handler = define.handlers(previewExitHandler());
```

The page gets `Cache-Tag: ez-all,c312,l868`. With the preview cookie, `query` reads the draft (`previewDocument`
with the token as a variable) and the response gets `Cache-Control: private, no-store`, no tags, no CDN cache header
and `Vary: Cookie`.

## API

| Export | What it does |
| --- | --- |
| `exponentialMiddleware({ client, cdn, prefix, previewCookie, stateKey, overflowCacheControl })` | `ctx.state.exponential` = `{ query, cacheTags, preview }`; after `ctx.next()` the tag header, or `private, no-store` for a preview |
| `webhookHandler(options)` | `{ POST }`: raw body (1 MB, 413 beyond), signature, `invalidate(tags)` |
| `previewHandler({ client })` | `{ GET }`: token checked, HttpOnly cookie, redirect to a path of the site |
| `previewExitHandler()` | `{ GET }`: drops the preview cookie |

## Security notes

- **Drafts never reach a shared cache**: a request with the preview cookie gets `Cache-Control: private, no-store`,
  no tag header, no CDN cache header (`CDN-Cache-Control`, `Cloudflare-CDN-Cache-Control`, `Surrogate-Control`,
  `Edge-Control` ...) and `Vary: Cookie`, whatever the route set. A response that sets a cookie is private too, and a
  non-2xx response is not tagged.
- The preview token goes to the API as a GraphQL variable, and only a well-formed token is used.
- Every request has its own tag set on `ctx.state`, so concurrent requests never mix their tags.
- Keep the client (and any API key) in server code; the visitor's cookies are never sent to the API.
- The webhook body is read raw with a size limit, and the signature is checked before anything is purged.
- Tags are never cut: too many for one header give `no-store` (opt in to a short public max-age with
  `overflowCacheControl`).
- Two middlewares need different `stateKey`s; with the same key, the inner one replaces the outer one's state.

See [docs/guide.md](docs/guide.md) for the longer how-to.

## License

GNU General Public License v2.0 or (at your option) any later version. Copyright (C) Exponential Foundation and 7x.
