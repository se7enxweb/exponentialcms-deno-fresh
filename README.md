# @exponentialcms/deno-fresh

[![CI](https://github.com/se7enxweb/exponentialcms-deno-fresh/actions/workflows/ci.yml/badge.svg)](https://github.com/se7enxweb/exponentialcms-deno-fresh/actions/workflows/ci.yml) [![Live integration](https://github.com/se7enxweb/exponentialcms-deno-fresh/actions/workflows/live.yml/badge.svg)](https://github.com/se7enxweb/exponentialcms-deno-fresh/actions/workflows/live.yml) [![License: MIT OR LGPL-2.1-or-later OR GPL-2.0-or-later](https://img.shields.io/badge/license-MIT%20OR%20LGPL--2.1--or--later%20OR%20GPL--2.0--or--later-blue)](LICENSING.md)

[Exponential CMS](https://github.com/se7enxweb/exponential) integration for **Fresh 2** on Deno, for developers of
Fresh sites that serve Exponential content: a middleware that
puts a `query` function on `ctx.state` and tags every response with the purge tags of the answers it used, the webhook
handler that drops cached pages on content changes, and the draft preview handlers, all in the shape of Fresh's
`define.handlers()`, plus Preact components (`RichText`, `ExpImage`) that render rich text and images without HTML
strings. An npm package (ESM and CommonJS, no runtime dependencies, `@exponentialcms/client` is a peer)
that Deno imports with `npm:` specifiers. The types are structural, so Fresh is not a dependency.

> New here? The [5-minute Hello World](https://github.com/se7enxweb/create-exponentialcms/blob/main/docs/getting-started.md) runs Exponential 6 in a container and puts a typed query on a page.

## Install

```bash
npm i @exponentialcms/deno-fresh @exponentialcms/client
```

> Not on npm yet: until the first release, install from GitHub instead (Node.js tooling; Deno's `npm:` specifiers
> need the registry release): `npm i github:se7enxweb/exponentialcms-deno-fresh github:se7enxweb/exponentialcms-client`.

In a Deno project, `deno.json`:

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

Peer dependencies: `@exponentialcms/client` ^1.0.0 (required); for the components of `@exponentialcms/deno-fresh/preact`
also `@exponentialcms/richtext` ^1.0.0 and `preact` 10.19 or later (optional: the root entry imports neither; every
Fresh project has Preact). Exponential 6.0 or later with the GraphQL API switched on; the field `links` of rich text
needs Exponential 6.0.15 or later (main). More: [docs/installation.md](docs/installation.md).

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

### Rendering rich text and images

`@exponentialcms/deno-fresh/preact` renders the fields of a page in a route or an island: Preact elements built from
the parsed tree (no `dangerouslySetInnerHTML`), link addresses checked, images with their size, `srcset`, `sizes` and
lazy loading.

```ts
// components/Article.ts (or .tsx with JSX)
import { h } from 'preact';
import type { ImageValueLike } from '@exponentialcms/client';
import type { RichTextLink } from '@exponentialcms/richtext';
import { ExpImage, RichText } from '@exponentialcms/deno-fresh/preact';

export function Article(props: { name: string; body: { xml: string | null; links?: RichTextLink[] }; image: ImageValueLike | null }) {
  return h('article', null, [
    h('h1', null, props.name),
    h(ExpImage, { image: props.image, alias: 'i1200', srcSetAliases: ['i480', 'i1200'], sizes: '100vw', loading: 'eager' }),
    h(RichText, { xml: props.body.xml, links: props.body.links, headingOffset: 1, resolveLink: (l) => (l.nodeId ? `/node/${l.nodeId}` : undefined) }),
  ]);
}
```

Ask the query for `body { xml links { urlId nodeId objectId href anchor } }` and
`image { alt variations(aliases: ["i480", "i1200"]) { alias url width height } }`. More:
[docs/rendering-components.md](docs/rendering-components.md).

## Features

- **`query()` on `ctx.state`** for every route below the middleware, typed with `gql` documents.
- **Purge tags on every response**: the tags of all answers a page used, in the header of your CDN (Cloudflare,
  Fastly, Netlify, Akamai, or the server's own), with a prefix for shared zones.
- **Safe caching rules**: never on previews, private responses, cookie-setting responses or errors; no-store when the
  tags overflow.
- **Draft previews**: entry and exit routes, `previewDocument` in pages, always private.
- **The webhook route**: raw body with a size limit, signature check, duplicate drop, your purge.
- **Preact components** `RichText` and `ExpImage`: no HTML strings, safe links, responsive images.
- **No Fresh dependency**: structural types; tested on Node with a stand-in router.

## API reference

Every export of both entry points with its full TSDoc and a type-checked example: [docs/api-reference.md](docs/api-reference.md).

| Export | What it does |
| --- | --- |
| `exponentialMiddleware({ client, cdn, prefix, previewCookie, stateKey, overflowCacheControl })` | `ctx.state.exponential` = `{ query, cacheTags, preview }`; after `ctx.next()` the tag header, or `private, no-store` for a preview |
| `webhookHandler(options)` | `{ POST }`: raw body (1 MB, 413 beyond), signature, `invalidate(tags)` |
| `previewHandler({ client })` | `{ GET }`: token checked, HttpOnly cookie, redirect to a path of the site |
| `previewExitHandler()` | `{ GET }`: drops the preview cookie |
| `DEFAULT_BODY_LIMIT` | `1048576`, the default webhook body limit |
| `RichText` (`/preact`) | a rich text as Preact elements: props `xml` or `document`, `links`, `resolveLink`, `link`, `embed`, `custom`, `headingOffset` |
| `ExpImage` (`/preact`) | an `<img>` of an image alias: props `image`, `alias`, `srcSetAliases`, `sizes`, `alt`, `loading`, `class` |

## Configuration

The options in short; every option with its full description: [docs/configuration.md](docs/configuration.md).

| Function | Option | Type | Default |
|---|---|---|---|
| `exponentialMiddleware` | `client` | `Pick<ExponentialClient, 'execute'>` | (required) |
| `exponentialMiddleware` | `cdn` | `'exponential' \| 'cloudflare' \| 'fastly' \| 'netlify' \| 'akamai'` | `'exponential'` |
| `exponentialMiddleware` | `prefix` | `string` | `''` |
| `exponentialMiddleware` | `previewCookie` | `string` | `'exp_preview'` |
| `exponentialMiddleware` | `stateKey` | `string` | `'exponential'` |
| `exponentialMiddleware` | `overflowCacheControl` | `string` | `'no-store'` |
| `webhookHandler` | `secret`, `invalidate` | `string`, `(tags, event) => void \| Promise<void>` | (required) |
| `webhookHandler` | `limitBytes` | `number` | `1048576` (`DEFAULT_BODY_LIMIT`) |
| `webhookHandler` | `tagPrefix`, `onEvent`, `toleranceSeconds`, `rememberDeliveries` | `string`, function, `number`, `number` | `''`, none, `300`, `1000` |
| `previewHandler` | `client` | `Pick<ExponentialClient, 'request'>` | (required) |
| `previewHandler` | `maxAgeSeconds`, `cookieName`, `secure`, `path` | `number`, `string`, `boolean`, `string` | `600`, `'exp_preview'`, `true` on `https:`, `'/'` |
| `previewExitHandler` | `cookieName`, `path` | `string` | `'exp_preview'`, `'/'` |
| `RichText` | `xml` / `document`, `headingOffset` | `string \| null` / `RichTextDocument`, `number` | none, `0` |
| `RichText` | `links`, `resolveLink`, `link`, `embed`, `custom` | see the API reference | `<a>`, nothing, a `data-custom` wrapper |
| `ExpImage` | `image`, `alias` | `ImageValueLike \| null`, `string` | (required) |
| `ExpImage` | `srcSetAliases`, `sizes`, `alt`, `class` | `string[]`, `string`, `string`, `string` | none, none, `''`, none |
| `ExpImage` | `loading` | `'lazy' \| 'eager'` | `'lazy'` |

## Errors

The package defines no error classes. Setup mistakes throw `TypeError` when a handler is built; requests fail with
the errors of `@exponentialcms/client`; the routes answer HTTP statuses. More:
[docs/errors-and-retries.md](docs/errors-and-retries.md).

| Error | Thrown by | When |
|---|---|---|
| `TypeError` | `exponentialMiddleware` | `prefix` holds characters other than letters, digits, `_ . -` |
| `TypeError` | `webhookHandler` | `limitBytes` is not a positive integer, `secret` is empty |
| `TypeError` | `previewHandler`, `previewExitHandler` | an invalid `cookieName` or `path`, a `maxAgeSeconds` that is not finite |
| `ExponentialGraphQLError`, `ExponentialHttpError`, `ExponentialNetworkError` ... (of `@exponentialcms/client`) | `ctx.state.exponential.query()` | the request failed; catch it in the route |
| `XmlParseError` (of `@exponentialcms/richtext`) | `RichText` (during render) | the stored XML does not parse |
| the error of your `invalidate` | `webhookHandler`'s `POST` | Fresh answers 500 and Exponential retries the delivery later |

The webhook route answers 401 (bad signature), 405 (not `POST`), 413 (too large), 400 (not an event); the preview
route 400 (no token) and 401 (refused token).

## Runtime compatibility

| Runtime | Supported | Tested in CI |
|---|---|---|
| Deno 2 | yes | not tested in CI yet: the runtime cases run in Deno only once `@exponentialcms/client` is on npm (Deno resolves the peer from `package.json`, whose development pin is a GitHub source); the package uses only Web APIs (`Request`, `Response`, `Headers`, Web Crypto) that Deno has |
| Node.js 20, 22, 24 | yes | yes (unit tests, and the runtime cases: middleware, webhook and preview routes over real HTTP, `test/runtime/cases.mjs`) |
| Bun | yes | yes (the runtime cases) |
| Cloudflare Workers (workerd) | yes | yes (the runtime cases) |
| Deno Deploy | yes | not tested in CI: the same runtime and Web APIs as Deno 2 |
| Fresh 2.x | yes | not tested in CI as Fresh itself: structural types, a stand-in router in the unit tests and a Fresh-shaped context in the runtime cases |
| Preact 10.19 and later (`/preact`) | yes | yes, Preact 10 (the unit tests render with `preact-render-to-string`) |
| ESM and CommonJS | both, typed | yes |
| Exponential | 6.0 or later, GraphQL API on | yes, in the daily live integration job |

## Security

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
- `RichText` and `ExpImage` never insert HTML strings: link addresses pass `safeHref` (`http:`, `https:`, `mailto:`,
  `tel:`, paths), `target="_blank"` links get `rel="noopener noreferrer"`, and an image whose address is not safe
  renders nothing. In an island, pass only public fields as props: island props are serialized into the page.

See [docs/guide.md](docs/guide.md) for the longer how-to.

## Related packages

- [@exponentialcms/client](https://github.com/se7enxweb/exponentialcms-client): the GraphQL client, cache tags, previews and webhooks the handlers build on.
- [@exponentialcms/richtext](https://github.com/se7enxweb/exponentialcms-richtext): the rich text parser behind `RichText`.
- [@exponentialcms/node](https://github.com/se7enxweb/exponentialcms-node): the same webhooks, previews and cache tags for Hono, Express, Fastify and NestJS.
- [@exponentialcms/react](https://github.com/se7enxweb/exponentialcms-react): the React counterparts of `RichText` and `ExpImage`.

## Documentation

Start at **[docs/README.md](docs/README.md)**: reading paths for beginners, Fresh developers, operations and
maintainers.

| | |
|---|---|
| [Getting started](docs/getting-started.md) | six steps to a tagged, purged, previewable Fresh site |
| [Configuration](docs/configuration.md) | every option, with type, default and example |
| [API reference](docs/api-reference.md) | every export, generated from the source |
| [Middleware](docs/middleware.md), [Previews](docs/previews.md), [Webhooks](docs/webhooks.md), [Rendering components](docs/rendering-components.md) | deep dives |
| [Caching](docs/caching.md), [Rendering and Deno Deploy](docs/rendering-ssr-ssg-edge.md) | how pages are cached and served |
| [Installation](docs/installation.md), [Authentication](docs/authentication.md), [Errors](docs/errors-and-retries.md), [Languages](docs/i18n.md) | guides |
| [Testing](docs/testing.md), [Security](docs/security.md), [Performance](docs/performance.md) | |
| [Troubleshooting](docs/troubleshooting.md), [FAQ](docs/faq.md), [Glossary](docs/glossary.md), [Exponential background](docs/exponential-background.md) | help |
| [Upgrading](docs/upgrading.md), [Maintainers](docs/maintainers.md) | policy and development |
| [Examples](examples/README.md) | 7 runnable programs |

Exponential itself: [doc.exponential.earth](https://doc.exponential.earth/) and
[github.com/se7enxweb/exponential](https://github.com/se7enxweb/exponential).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). The checks CI runs:

```bash
npm ci
npm run lint && npm run typecheck && npm test && npm run build && npm run docs:check && npm run examples
```

## License

Available under the MIT License, the GNU Lesser General Public License v2.1 or later, or the GNU General Public
License v2.0 or later, at your choice: `MIT OR LGPL-2.1-or-later OR GPL-2.0-or-later`.

Copyright (c) 2026 7x (se7enx.com); Copyright (C) Exponential Foundation and 7x. See [LICENSING.md](LICENSING.md)
and the license texts [LICENSE-MIT](LICENSE-MIT), [LICENSE-LGPL-2.1-or-later](LICENSE-LGPL-2.1-or-later) and
[LICENSE-GPL-2.0-or-later](LICENSE-GPL-2.0-or-later).
