# Examples

**What this is.** Runnable programs, one feature each, that cover every export of `@exponentialcms/deno-fresh`. They
run on Node in CI against the mock site of [`_mock/site.ts`](_mock/site.ts) and a stand-in for Fresh's router
([`_mock/fresh.ts`](_mock/fresh.ts)), and assert what they print. **When to use it.** Copy the one closest to your
need into your Fresh app.

Quick example, run them all:

```bash
npm ci && npm run build && npm run examples
```

| # | Example | Shows |
|---|---|---|
| 01 | [quickstart](01-quickstart/) | `exponentialMiddleware`, `ExponentialState.query` |
| 02 | [cdn-prefix-state-keys](02-cdn-prefix-state-keys/) | `cdn`, `prefix`, `stateKey`, two middlewares |
| 03 | [previews-in-pages](03-previews-in-pages/) | `preview`, `previewDocument`, private responses |
| 04 | [caching-rules](04-caching-rules/) | non-2xx, private, cookies, `overflowCacheControl`, immutable headers |
| 05 | [webhook-route](05-webhook-route/) | `webhookHandler`, `limitBytes`, `DEFAULT_BODY_LIMIT`, every status |
| 06 | [preview-routes](06-preview-routes/) | `previewHandler`, `previewExitHandler`, `cookieName` |
| 07 | [typed-state](07-typed-state/) | `ExponentialState`, `ExponentialMiddlewareOptions`, `FreshContextLike`, `FreshHandlerLike` |

## In a Fresh app

In a real app, Fresh calls the middleware and the handlers; you never call `serve()` of the stand-in. Put the
middleware in `routes/_middleware.ts`, the handlers in `routes/api/*.ts`, and import both packages with `npm:`
specifiers. Leave out `fetch: site.fetch` to talk to your site.
