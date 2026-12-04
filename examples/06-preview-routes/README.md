# 06: Preview routes

**Shows:** `previewHandler()` and `previewExitHandler()`, with `maxAgeSeconds` and `cookieName`.

```bash
npm run build && npm run examples -- 06
```

| Status of `previewHandler` | When |
|---|---|
| 307 | the site accepted the token: cookie set, redirect to `to` (a path of this site, else `/`) |
| 400 | no token, or not well-formed |
| 401 | the site refused the token |
| 405 | not `GET` or `HEAD` |
| 503 | the site could not be asked (network, 5xx, rate limit) |

When you rename the cookie, give the **same** name to `previewHandler` and `previewExitHandler` (`cookieName`) and to
`exponentialMiddleware` (`previewCookie`), or pages never see the preview.
