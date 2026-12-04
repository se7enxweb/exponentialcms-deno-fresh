// The live smoke test of a package without contract tests of its own: the built package loads (ESM and CJS), and the
// client it builds on answers a read on the live site (EXPONENTIAL_CONTRACT_URL; reads only).
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { URL } from 'node:url';

const url = process.env.EXPONENTIAL_CONTRACT_URL;
if (!url) {
  console.error('FAIL: EXPONENTIAL_CONTRACT_URL is not set');
  process.exit(1);
}
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const entries = Object.keys(pkg.exports ?? { '.': {} }).filter((k) => k !== './package.json');
const require = createRequire(import.meta.url);
for (const entry of entries) {
  const spec = entry === '.' ? pkg.name : `${pkg.name}/${entry.replace(/^\.\//, '')}`;
  await import(spec);
  try {
    require(spec);
  } catch (error) {
    // an ESM-only entry (no require condition) is fine
    if (pkg.exports?.[entry]?.require) throw error;
  }
}
const { createClient, apiKey } = await import('@exponentialcms/client');
const key = process.env.EXPONENTIAL_CONTRACT_KEY;
const client = createClient({ url, ...(key ? { auth: apiKey(key) } : {}) });
const result = await client.execute('{ siteaccess { name schemaHash } node(urlAlias: "") { id name } }');
if (!result.data.siteaccess?.schemaHash || !result.data.node?.id) {
  console.error('FAIL: the live site answered without a siteaccess or a root node');
  process.exit(1);
}
console.log(`PASS: ${pkg.name} (${entries.length} entries) loads; the live site answers (siteaccess ${result.data.siteaccess.name}, schema ${result.data.siteaccess.schemaHash}, ${result.cacheTags.length} cache tags)`);
