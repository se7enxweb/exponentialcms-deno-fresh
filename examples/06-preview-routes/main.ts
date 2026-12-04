// The routes that start and end a preview.
import assert from 'node:assert/strict';
import { createClient } from '@exponentialcms/client';
import { previewExitHandler, previewHandler } from '@exponentialcms/deno-fresh';
import { mockSite, show } from '../_mock/site.js';

const site = mockSite({
  operations: {
    ExponentialPreviewCheck: (request) =>
      request.variables?.['token'] === 'exp1.valid'
        ? { data: { preview: { id: 59338 } } }
        : { data: { preview: null }, errors: [{ message: 'The preview token is not valid.', extensions: { code: 'FORBIDDEN' } }] },
  },
});
const client = createClient({ url: 'https://cms.example.com', fetch: site.fetch });

// routes/api/preview.ts
const { GET: start } = previewHandler({ client, maxAgeSeconds: 900 });
const entered = await start({ req: new Request('https://www.example.com/api/preview?token=exp1.valid&to=/news') });
show(entered.status, entered.headers.get('Location'), entered.headers.get('Set-Cookie'));
assert.equal(entered.status, 307);
assert.equal(entered.headers.get('Location'), '/news');
assert.match(entered.headers.get('Set-Cookie') ?? '', /^exp_preview=exp1\.valid; Path=\/; HttpOnly; SameSite=Lax; Max-Age=900; Secure$/);

assert.equal((await start({ req: new Request('https://www.example.com/api/preview?token=exp1.forged') })).status, 401);
assert.equal((await start({ req: new Request('https://www.example.com/api/preview') })).status, 400);
const offsite = await start({ req: new Request('https://www.example.com/api/preview?token=exp1.valid&to=https://evil.example/') });
assert.equal(offsite.headers.get('Location'), '/');

// routes/api/preview/exit.ts
const { GET: exit } = previewExitHandler();
const left = await exit({ req: new Request('https://www.example.com/api/preview/exit?to=/news') });
assert.equal(left.status, 307);
assert.match(left.headers.get('Set-Cookie') ?? '', /^exp_preview=; Path=\/; HttpOnly; SameSite=Lax; Max-Age=0$/);

// a cookie of its own name (pass the same name to the middleware as previewCookie)
const { GET: hostOnly } = previewHandler({ client, cookieName: '__Host-exp_preview' });
const named = await hostOnly({ req: new Request('https://www.example.com/api/preview?token=exp1.valid') });
assert.match(named.headers.get('Set-Cookie') ?? '', /^__Host-exp_preview=exp1\.valid;/);
