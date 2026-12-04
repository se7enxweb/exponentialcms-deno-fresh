# 04: The caching rules

**Shows:** how `exponentialMiddleware()` decides what to tag: non-2xx responses, private responses, responses that set
a cookie, tags that overflow one header (`overflowCacheControl`), responses with immutable headers, and routes that
ran no query.

```bash
npm run build && npm run examples -- 04
```

| The route's response | What the middleware does |
|---|---|
| 2xx, public, no cookie | adds the tags to the CDN's tag header (merged with tags the route set) |
| not 2xx (404, a redirect) | leaves it alone |
| `Cache-Control` `private` or `no-store` | no tags; removes every CDN cache header and tag header |
| sets a cookie | made private: `private, no-store`, no CDN headers, `Vary: Cookie` |
| tags longer than one header (16 000 characters) | no tags, no CDN cache headers, `Cache-Control: no-store` or `overflowCacheControl` |
| immutable headers (a `fetch` answer passed through) | a copy of the response with the new headers |
| no query ran through `ctx.state` | returned unchanged |

Set `Cache-Control` in the route: the middleware reads it to decide, and never makes a response more public than the
route made it.
