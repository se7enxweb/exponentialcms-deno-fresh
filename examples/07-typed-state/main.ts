// The structural types: an app state typed with ExponentialState, and handlers typed as FreshHandlerLike.
import assert from 'node:assert/strict';
import { createClient } from '@exponentialcms/client';
import {
  exponentialMiddleware,
  previewExitHandler,
  type ExponentialMiddlewareOptions,
  type ExponentialState,
  type FreshContextLike,
  type FreshHandlerLike,
} from '@exponentialcms/deno-fresh';
import { mockSite } from '../_mock/site.js';

// utils.ts of an app: its state, with the middleware's state under the default key
interface State {
  exponential: ExponentialState;
  user?: string;
}

const site = mockSite({ operations: { Menu: () => ({ data: { menu: ['Home', 'News'] }, cacheTags: ['pl2'] }) } });
const options: ExponentialMiddlewareOptions = { client: createClient({ url: 'https://cms.example.com', fetch: site.fetch }) };
const middleware = exponentialMiddleware(options);

// any context with req, state and next() fits FreshContextLike
const state = {} as State;
const ctx: FreshContextLike<State> = {
  req: new Request('https://www.example.com/'),
  state,
  next: async () => {
    const data = await ctx.state.exponential.query<{ menu: string[] }>('query Menu { menu }');
    return new Response(data.menu.join(', '), { headers: { 'Cache-Control': 'public, max-age=60' } });
  },
};
const response = await middleware(ctx);
assert.equal(await response.text(), 'Home, News');
assert.equal(response.headers.get('X-Exponential-Cache-Tags'), 'pl2');
assert.equal(state.exponential.preview, false);

// a handler typed as Fresh calls it
const exit: FreshHandlerLike = previewExitHandler().GET;
assert.equal((await exit({ req: new Request('https://www.example.com/api/preview/exit') })).headers.get('Location'), '/');
