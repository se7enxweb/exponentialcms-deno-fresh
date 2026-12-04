# 01: Quick start

The middleware puts `query()` on `ctx.state.exponential`; a page runs its query through it; the response leaves with
the purge tags of every answer in the CDN's tag header.

**Shows:** `exponentialMiddleware()` with `cdn`, `ExponentialState.query()`.

```bash
npm run build && npm run examples -- 01
```

In a Fresh app the two pieces live in `routes/_middleware.ts` and `routes/[...path].tsx`; here `examples/_mock/fresh.ts`
calls them the way Fresh's router does. The page sets `Cache-Control: public, s-maxage=300`; the middleware adds
`Cache-Tag: ez-all,c312,l868,pl556`, so a purge of `c312` (the object) reaches this page.
