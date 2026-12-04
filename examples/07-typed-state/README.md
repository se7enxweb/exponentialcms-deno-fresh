# 07: Typed state and handlers

**Shows:** the structural types `ExponentialState`, `ExponentialMiddlewareOptions`, `FreshContextLike` and
`FreshHandlerLike`, used without Fresh.

```bash
npm run build && npm run examples -- 07
```

The package imports nothing from Fresh. Its types describe what it reads (`ctx.req`, `ctx.state`, `ctx.next()`), so a
Fresh 2 context fits them, and so does a context you build yourself in a test.
