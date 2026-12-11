# Changelog

## 1.0.3 (2026-12-10)

- Updated: Published from GitHub Actions with npm provenance: the package page on npmjs.com links the commit
  and the workflow run that built this version. The code is the same as in 1.0.2.

## 1.0.2 (2026-12-09)

The first release on npm. The GitHub tag v1.0.0 marks an earlier state of this work and was never published
to npm; everything since the start of the package is listed here.

- Updated: The license expression is `MIT OR LGPL-2.1-or-later OR GPL-2.0-or-later`, in that order everywhere.
  LICENSING.md explains the choice, the texts are in the root (LICENSE-*) and in LICENSES/ with REUSE.toml, so
  GitHub and npm both detect the licenses.
- Added: CONTRIBUTING.md, and the release workflow: a tag `v<version>` on main publishes the package to npm with
  provenance after the release gates (metadata, license, docs, npm pack contents, publint, Are the types wrong?).
- Updated: documentation: a guide per topic (getting started, installation, configuration, authentication, errors,
  caching, rendering and Deno Deploy, languages, testing, security, performance, troubleshooting, FAQ, upgrading,
  maintainers, glossary), deep dives on the middleware, previews and webhooks, an API reference generated from TSDoc
  with an example for every export, and 7 runnable examples; CI type-checks every code block and runs the examples.
- Added: `exponentialMiddleware()`: a `query` function on `ctx.state` that collects the purge tags of the request and
  writes them on the response after `ctx.next()`; drafts (`previewDocument` with the token as a variable) as
  `private, no-store` without tags.
- Added: `webhookHandler()`, `previewHandler()` and `previewExitHandler()` in the shape of `define.handlers()`.
- Updated: built on `makePrivate` and `applyCacheTags` of the client: previews drop every CDN cache header and add
  `Vary: Cookie`; non-2xx and cookie-setting responses are not tagged; tags that do not fit give `no-store`
  (`overflowCacheControl` replaces `fallbackMaxAge`); the webhook verifies over the exact bytes and checks
  `limitBytes` when it is built; the docs say that two middlewares need their own `stateKey`.
- Added: `@exponentialcms/deno-fresh/preact`, Preact components for Fresh routes and islands: `RichText` renders a rich text as Preact elements (no `dangerouslySetInnerHTML`, link addresses checked with `safeHref`, `links` from the GraphQL API, your own link, embed and custom components) and `ExpImage` an image alias with width, height, srcset, sizes and lazy loading. `preact` and `@exponentialcms/richtext` are optional peers; the root entry imports neither.
- Added: runtime cases (middleware, webhook and preview routes over real HTTP) that CI runs in Node.js, Bun and workerd. Deno 2 joins once `@exponentialcms/client` is on npm (Deno resolves the peer from `package.json`, whose development pin is still a GitHub source); until then the README says Deno is not tested in CI.
- Updated: the README follows the shared standard of the SDK: install with npm and Deno, rendering components, configuration and errors tables, a runtime table that says what CI really runs, security and related packages; the API reference covers both entry points.
- Updated: CI runs the release gates as blocking checks.
- Updated: the tests run against the current `@exponentialcms/client`, whose webhook tags also purge the path (`p<node>`) and search answers (`dq`), and whose default `fetch` works in Workers.

