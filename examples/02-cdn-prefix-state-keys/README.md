# 02: CDNs, prefixes and state keys

**Shows:** the options `cdn`, `prefix` and `stateKey` of `exponentialMiddleware()`, two middlewares on one route, and
the start-up check of `prefix`.

```bash
npm run build && npm run examples -- 02
```

| `cdn` | Header written | Separator |
|---|---|---|
| `exponential` (default) | `X-Exponential-Cache-Tags` | space |
| `cloudflare` | `Cache-Tag` | `,` |
| `fastly` | `Surrogate-Key` | space |
| `netlify` | `Netlify-Cache-Tag` | `,` |
| `akamai` | `Edge-Cache-Tag` | `,` |

Two middlewares with the **same** `stateKey` clash: the inner one replaces the outer one's state, so the outer one
sees none of the tags and writes none. Give each its own key.
