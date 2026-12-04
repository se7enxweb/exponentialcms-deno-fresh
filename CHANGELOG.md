# Changelog

## 1.0.0 (not released yet)

- Added: `exponentialMiddleware()`: a `query` function on `ctx.state` that collects the purge tags of the request and
  writes them on the response after `ctx.next()`; drafts (`previewDocument` with the token as a variable) as
  `private, no-store` without tags.
- Added: `webhookHandler()`, `previewHandler()` and `previewExitHandler()` in the shape of `define.handlers()`.
