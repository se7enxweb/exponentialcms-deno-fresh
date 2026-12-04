# Webhooks (deep dive)

**What this is.** The revalidation route: setting up the end point on the site, what `webhookHandler` checks, purging
your CDN, and running it on many isolates. **When to use it.** Purging cached pages when editors publish.

Quick example:

```ts
// routes/api/revalidate.ts
import { webhookHandler } from '@exponentialcms/deno-fresh';

export const handler = define.handlers(webhookHandler({
  secret: Deno.env.get('EXPONENTIAL_WEBHOOK_SECRET') ?? 'set-me',
  invalidate: (tags) => cdn.purgeTags(tags),
}));
```

## 1. The end point on the site

```bash
./console exp:graphql:webhooks --add=front --url=https://www.example.com/api/revalidate \
    --events=publish,update,move,hide,reveal,trash,delete,clear --apply
./console exp:graphql:webhooks --test=front --apply
```

The first command prints the signing secret once: put it into `EXPONENTIAL_WEBHOOK_SECRET` of the app. Keep
`Payload=event` (the default).

## 2. What the handler does

1. `405` unless `POST`.
2. `500` if the body was already read (by another middleware).
3. Reads at most `limitBytes` (1 MiB) as raw bytes; `413` beyond.
4. Verifies the HMAC-SHA-256 signature over those bytes and the timestamp (300 s); `401` with the reason.
5. Parses the event; `400` if it is not one.
6. `200 duplicate` for a delivery id this isolate has handled.
7. Calls `invalidate(tags, event)` with the event's tags (prefixed by `tagPrefix`), then `onEvent`; answers `204`.

If `invalidate` throws, the handler throws: Fresh answers 500 and Exponential delivers the event again (after 30 s,
doubling, up to 8 attempts). The failed delivery is not remembered, so the retry is processed.

## 3. Purging

```ts
// a Cloudflare purge by tag (Enterprise zones)
import { webhookHandler } from '@exponentialcms/deno-fresh';

export const handler = define.handlers(webhookHandler({
  secret: Deno.env.get('EXPONENTIAL_WEBHOOK_SECRET') ?? 'set-me',
  invalidate: async (tags) => {
    const response = await fetch(`https://api.cloudflare.com/client/v4/zones/${Deno.env.get('CF_ZONE') ?? ''}/purge_cache`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${Deno.env.get('CF_TOKEN') ?? ''}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ tags }),
    });
    if (!response.ok) throw new Error(`purge failed: ${response.status}`);
  },
}));
```

`@exponentialcms/edge` has ready purge functions for Cloudflare and Netlify.

## 4. Many isolates

On Deno Deploy every isolate remembers its own delivery ids. A retried delivery may reach another isolate and purge
twice, which is harmless. If your `invalidate` does more than purge (sends mail, writes data), de-duplicate by the
event id in Deno KV:

```ts
import { webhookHandler } from '@exponentialcms/deno-fresh';

interface AtomicOperation {
  check(check: { key: unknown[]; versionstamp: null }): AtomicOperation;
  set(key: unknown[], value: unknown): AtomicOperation;
  commit(): Promise<{ ok: boolean }>;
}
declare const kv: { atomic(): AtomicOperation }; // await Deno.openKv() in your app

export const handler = define.handlers(webhookHandler({
  secret: Deno.env.get('EXPONENTIAL_WEBHOOK_SECRET') ?? 'set-me',
  rememberDeliveries: 0,
  invalidate: async (tags, event) => {
    const key = ['exp-event', event.id];
    const first = await kv.atomic().check({ key, versionstamp: null }).set(key, true).commit();
    if (!first.ok) return; // another isolate handled this event
    await cdn.purgeTags(tags);
  },
}));
```

## 5. Body readers

The route must get the untouched body. A middleware that parses bodies (for forms) must skip `/api/revalidate`; else
the handler answers 500 and cannot verify the signature.
