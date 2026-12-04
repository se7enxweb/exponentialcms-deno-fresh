# Troubleshooting

**What this is.** Symptoms, causes and fixes for a Fresh app using `@exponentialcms/deno-fresh`. **When to use it.**
Something does not behave and the error alone does not say why.

Quick example, print what the middleware knows at the end of a route:

```ts
export const handler = define.handlers({
  async GET(ctx) {
    const data = await ctx.state.exponential.query('{ siteaccess { name } currentUser { signedInBy } }');
    console.log(data, [...ctx.state.exponential.cacheTags], ctx.state.exponential.preview);
    return new Response('ok', { headers: { 'Cache-Control': 'public, s-maxage=60' } });
  },
});
```

## The middleware

| Symptom | Cause | Fix |
|---|---|---|
| `ctx.state.exponential` is `undefined` | the route is not below the `_middleware.ts` that installs it, or `stateKey` differs | move the middleware up, or read `ctx.state[<stateKey>]` |
| no tag header | no query ran through `ctx.state.exponential.query` (a direct client call is not noted) | use `query()` |
| no tag header on a page that queried | the response is not 2xx, is private, sets a cookie, or the request had the preview cookie | see the rules in [caching.md](caching.md) |
| `Cache-Control: no-store` appeared | the tags did not fit one header | fewer items per page, or `overflowCacheControl` |
| tags of an outer middleware are missing | two middlewares share a `stateKey` | give each its own |
| `TypeError` at start-up | `prefix` has a space, colon or other character | letters, digits, `_ . -` only |
| the CDN ignores the header | wrong `cdn` for your CDN, or the CDN plan does not purge by tag | check the header name in [configuration.md](configuration.md) |

## Previews

| Symptom | Cause | Fix |
|---|---|---|
| pages show published content during a preview | no `previewDocument` passed to `query()` | pass one that reads `preview(token: $token)` |
| the preview cookie is set but pages are not private | the middleware's `previewCookie` differs from the handler's `cookieName` | use the same name |
| `previewHandler` answers 401 | the token expired (default 1 hour on the site), was changed, or the site's secret key rotated | create a new token |
| 503 from `previewHandler` | the site could not be reached | check the client's URL and network |
| the cookie is not kept | `Secure` on an `http:` site in development, or `__Host-` with a `path` | use https, or `secure: false` locally |

## Webhooks

| Symptom | Cause | Fix |
|---|---|---|
| always 401 `bad_signature` | wrong secret, or a middleware changed the body | check `EXPONENTIAL_WEBHOOK_SECRET`; no body-reading middleware on the route |
| always 401 `stale_timestamp` | the server's clock | sync the clock |
| 500 "the request body was read before the webhook handler" | a middleware read the body | exclude the route from that middleware |
| 400 "no event" | the end point sends a query's answer | `Payload=event` on the end point |
| purges miss | `prefix` and `tagPrefix` differ, or the CDN purge failed silently | make them equal; throw in `invalidate` on failure |

## The site

| Symptom | Cause | Fix |
|---|---|---|
| `ExponentialHttpError` 404 / `DISABLED` | the API is off in that siteaccess | `./console exp:graphql:enable --siteaccess=<name> --apply` |
| `ExponentialRateLimitError` | all requests of your server share one anonymous budget | a CDN, fewer queries, or a public read key |
| fields `null` | the anonymous user may not read them | check the role Anonymous |

More: [exponential-background.md](exponential-background.md) and the client's troubleshooting page.
