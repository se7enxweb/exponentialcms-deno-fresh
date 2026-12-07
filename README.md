# @exponentialcms/deno-fresh

[![CI](https://github.com/se7enxweb/exponentialcms-deno-fresh/actions/workflows/ci.yml/badge.svg)](https://github.com/se7enxweb/exponentialcms-deno-fresh/actions/workflows/ci.yml) [![Live integration](https://github.com/se7enxweb/exponentialcms-deno-fresh/actions/workflows/live.yml/badge.svg)](https://github.com/se7enxweb/exponentialcms-deno-fresh/actions/workflows/live.yml) [![License: MIT OR LGPL-2.1-or-later OR GPL-2.0-or-later](https://img.shields.io/badge/license-MIT%20OR%20LGPL--2.1--or--later%20OR%20GPL--2.0--or--later-blue)](LICENSING.md) ![npm: not published yet](https://img.shields.io/badge/npm-not%20published%20yet-lightgrey)

[Exponential CMS](https://github.com/se7enxweb/exponential) integration for **Fresh 2** on Deno: a middleware that
puts a `query` function on `ctx.state` and tags every response with the purge tags of the answers it used, the webhook
handler that drops cached pages on content changes, and the draft preview handlers, all in the shape of Fresh's
`define.handlers()`. An npm package (ESM and CommonJS, no runtime dependencies, `@exponentialcms/client` is a peer)
that Deno imports with `npm:` specifiers. The types are structural, so Fresh is not a dependency.

> Status: 1.0.0, not published yet. Peer: `@exponentialcms/client` ^1.0.0.

> New here? The [5-minute Hello World](https://github.com/se7enxweb/create-exponentialcms/blob/main/docs/getting-started.md) runs Exponential 6 in a container and puts a typed query on a page.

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

## Features

- **`query()` on `ctx.state`** for every route below the middleware, typed with `gql` documents.
- **Purge tags on every response**: the tags of all answers a page used, in the header of your CDN (Cloudflare,
  Fastly, Netlify, Akamai, or the server's own), with a prefix for shared zones.
- **Safe caching rules**: never on previews, private responses, cookie-setting responses or errors; no-store when the
  tags overflow.
- **Draft previews**: entry and exit routes, `previewDocument` in pages, always private.
- **The webhook route**: raw body with a size limit, signature check, duplicate drop, your purge.
- **No Fresh dependency**: structural types; tested on Node with a stand-in router.

## Compatibility

| | Supported | Tested in CI |
|---|---|---|
| Fresh | 2.x | no (structural types; a stand-in router in tests) |
| Deno, Deno Deploy | 2.x, current | no |
| Node.js (tests, tooling) | 20, 22, 24 | yes |
| `@exponentialcms/client` (peer) | ^1.0.0 | yes |
| Exponential | 6.0 and later, GraphQL API on | daily live job |

## Documentation

Start at **[docs/README.md](docs/README.md)**: reading paths for beginners, Fresh developers, operations and
maintainers.

| | |
|---|---|
| [Getting started](docs/getting-started.md) | six steps to a tagged, purged, previewable Fresh site |
| [Configuration](docs/configuration.md) | every option, with type, default and example |
| [API reference](docs/api-reference.md) | every export, generated from the source |
| [Middleware](docs/middleware.md), [Previews](docs/previews.md), [Webhooks](docs/webhooks.md) | deep dives |
| [Caching](docs/caching.md), [Rendering and Deno Deploy](docs/rendering-ssr-ssg-edge.md) | how pages are cached and served |
| [Installation](docs/installation.md), [Authentication](docs/authentication.md), [Errors](docs/errors-and-retries.md), [Languages](docs/i18n.md) | guides |
| [Testing](docs/testing.md), [Security](docs/security.md), [Performance](docs/performance.md) | |
| [Troubleshooting](docs/troubleshooting.md), [FAQ](docs/faq.md), [Glossary](docs/glossary.md), [Exponential background](docs/exponential-background.md) | help |
| [Upgrading](docs/upgrading.md), [Maintainers](docs/maintainers.md) | policy and development |
| [Examples](examples/README.md) | 7 runnable programs |

## Development

```bash
npm ci
npm run lint && npm run typecheck && npm test && npm run build && npm run docs:check && npm run examples
```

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

Available under the MIT License, the GNU Lesser General Public License v2.1 or later, or the GNU General Public
License v2.0 or later, at your choice: `MIT OR LGPL-2.1-or-later OR GPL-2.0-or-later`.

Copyright (c) 2026 7x (se7enx.com); Copyright (C) Exponential Foundation and 7x. See [LICENSING.md](LICENSING.md)
and the license texts [LICENSE-MIT](LICENSE-MIT), [LICENSE-LGPL-2.1-or-later](LICENSE-LGPL-2.1-or-later) and
[LICENSE-GPL-2.0-or-later](LICENSE-GPL-2.0-or-later).
