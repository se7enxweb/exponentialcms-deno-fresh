# 05: The webhook route

**Shows:** `webhookHandler()` with `limitBytes`, `DEFAULT_BODY_LIMIT`, and every answer of the route.

```bash
npm run build && npm run examples -- 05
```

| Status | When |
|---|---|
| 204 | verified, new delivery, `invalidate()` done |
| 200 | a delivery id this process has handled before |
| 400 | not JSON, or no `data.contentEvent` (the end point needs `Payload=event`) |
| 401 | missing headers, a stale timestamp, or a bad signature |
| 405 | not `POST` (with `Allow: POST`) |
| 413 | the body is larger than `limitBytes` (1 MiB by default) |
| 500 | another middleware read the body before the handler |

If `invalidate()` throws, the handler throws: Fresh answers 500 and Exponential retries the delivery later. Set the end
point up on the server with
`./console exp:graphql:webhooks --add=front --url=https://www.example.com/api/revalidate --apply`.
