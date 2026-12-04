# Changelog

## 1.0.0 (not released yet)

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
