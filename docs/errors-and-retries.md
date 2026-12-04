# Errors and retries

**What this is.** What each part of `@exponentialcms/deno-fresh` throws or answers when something goes wrong, what the
client retries on its own, and how to turn failures into good pages. **When to use it.** Writing error handling in
routes, or reading a failure in a log.

Quick example, a page that maps the client's errors to answers:

```ts
import { ExponentialError, ExponentialGraphQLError } from '@exponentialcms/client';

export const handler = define.handlers({
  async GET(ctx) {
    try {
      const data = await ctx.state.exponential.query<{ node: { name: string } | null }>('{ node(urlAlias: "news") { name } }');
      if (!data.node) return new Response('Not found', { status: 404 });
      return new Response(data.node.name, { headers: { 'Cache-Control': 'public, s-maxage=300' } });
    } catch (error) {
      if (error instanceof ExponentialGraphQLError && error.hasCode('FORBIDDEN')) return new Response('Forbidden', { status: 403 });
      if (error instanceof ExponentialError) return new Response('Try again later', { status: 503, headers: { 'Retry-After': '30' } });
      throw error;
    }
  },
});
```

## Thrown when you build things

These throw at start-up (when `_middleware.ts` or the route module is loaded), so a misconfiguration fails the deploy,
not the first visitor:

| Call | Throws | When |
|---|---|---|
| `exponentialMiddleware(options)` | `TypeError` | `prefix` holds characters other than letters, digits, `_ . -` |
| `webhookHandler(options)` | `TypeError` | `limitBytes` is not a positive integer; `secret` is empty; the receiver's own checks |
| `previewHandler(options)` | `TypeError` | an invalid `cookieName`, `path` or a `maxAgeSeconds` that is not finite |
| `previewExitHandler(options)` | `TypeError` | an invalid `cookieName` or `path` |

## Thrown while a request runs

| Where | What | Your route sees |
|---|---|---|
| `ctx.state.exponential.query()` | every error of the client: `ExponentialGraphQLError`, `ExponentialHttpError`, `ExponentialRateLimitError`, `ExponentialNetworkError`, `ExponentialTimeoutError` ... | the error; catch it in the route |
| the middleware itself | nothing of its own: an error of the route propagates through it unchanged | Fresh's error page |
| `webhookHandler`'s `invalidate` failing | the handler throws | Fresh answers 500, and Exponential retries the delivery later |

A query that reads content the user may not see does **not** throw: the field is `null`. Answer 404 for `null`.

## Answers of the routes

| Route | Status | Meaning |
|---|---|---|
| `webhookHandler` | 204 | handled |
| | 200 `duplicate` | a delivery id seen before in this isolate |
| | 400 | not JSON, or no `data.contentEvent` (the end point needs `Payload=event`) |
| | 401 | `missing`, `stale_timestamp` or `bad_signature` |
| | 405 | not `POST` (with `Allow: POST`) |
| | 413 | larger than `limitBytes` |
| | 500 | another middleware read the body first |
| `previewHandler` | 307 | entered the preview |
| | 400 | no token, or a malformed one |
| | 401 | the site refused the token |
| | 405 | not `GET`/`HEAD` |
| | 503 | the site could not be asked |
| `previewExitHandler` | 307 | left the preview |

## What the client retries

Your client retries **queries** on network errors, timeouts, 502/503/504 and short rate limits (3 attempts by default,
with backoff). A page therefore waits at most about `3 × timeoutMs` plus backoff before it fails. For pages, lower
`timeoutMs` (for example 5 s) so a slow CMS gives a quick 503 instead of a hanging request. Webhook deliveries are
retried by **Exponential**, not by this package: answer non-2xx and the server sends the delivery again (after 30 s,
doubling, up to 8 times).

## Errors and caching

The middleware never tags a non-2xx response, so an error page you return is not purgeable by tag: give it a short
`Cache-Control` (or `no-store`) so a CDN does not keep it.
