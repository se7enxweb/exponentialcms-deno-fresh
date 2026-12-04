// Ambient names the documentation's code blocks may use without setting them up first (scripts/check-doc-blocks.mjs
// type-checks every block with these files). Each stands for something your own Fresh app has.
import type { ExponentialClient } from '@exponentialcms/client';
import type { ExponentialState } from '@exponentialcms/deno-fresh';
import type { Define } from 'fresh';

declare global {
  /** A client of your site, as `createClient({ url, siteaccess })` makes it (lib/exponential.ts). */
  const client: ExponentialClient;
  /** The Web Request a route received. */
  const request: Request;
  /** The `define` of your app's utils.ts: `createDefine<State>()` with `State = { exponential: ExponentialState }`. */
  const define: Define<{ exponential: ExponentialState }>;
  /** Your CDN's purge function (for example `cloudflarePurgeTags` of @exponentialcms/edge). */
  const cdn: { purgeTags(tags: string[]): Promise<void> };
}

export {};
