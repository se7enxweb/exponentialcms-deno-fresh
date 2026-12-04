# 03: Previews in pages

**Shows:** `ExponentialState.preview`, the `previewDocument` option of `query()`, the private response of a preview
request, and what happens with a malformed cookie.

```bash
npm run build && npm run examples -- 03
```

| Request | `query()` runs | Response |
|---|---|---|
| no preview cookie | the document | the route's `Cache-Control`, tags added |
| cookie with a well-formed token, `previewDocument` given | `previewDocument` with the variables plus `token` | `private, no-store`, no tags, no CDN cache header, `Vary: Cookie` |
| cookie with a well-formed token, no `previewDocument` | the document (published content) | private, as above |
| cookie with a malformed value | the document | private, as above |

The token is sent only as the GraphQL variable `token`, and only when it is letters, digits, `_`, `.` and `-`
(at most 4096 characters). Any preview cookie makes the response private, so a draft can never reach a CDN.
