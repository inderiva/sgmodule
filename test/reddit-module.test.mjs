import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('Reddit Stash override targets translation and ad payloads', async () => {
  const override = await readFile(resolve(rootDir, 'Reddit.Translation.stoverride'), 'utf8');

  assert.match(override, /^name: 'Reddit 自动翻译与去广告'$/m);
  assert.match(override, /^  mitm:\n/m);
  for (const host of ['gql.reddit.com', 'gql-fed.reddit.com', 'cf.gql-fed.reddit.com']) {
    assert.match(override, new RegExp(`^    - ${host.replaceAll('.', '\\.')}$`, 'm'));
  }

  const headerLine = override.split('\n').find((line) => line.includes('request-replace x-reddit-translations'));
  assert.ok(headerLine, 'missing Reddit translation header rewrite');
  assert.match(headerLine, /request-replace x-reddit-translations enabled, seo, zh-hans/);
  const headerPattern = headerLine.match(/- '([^ ]+) request-replace/)[1];
  assert.doesNotThrow(() => new RegExp(headerPattern));
  assert.match(override, /postsInfoByIds\? != null/);
  assert.match(override, /isCreatedFromAdsUi \/\/ false\) != true/);
  assert.match(override, /pdpCommentsAds\? != null/);
  assert.match(override, /pdpCommentsAds\.adPosts = \[\]/);
  assert.match(override, /commentForest\? != null/);
  assert.match(override, /test\("\(\?i\)\(ad\|promoted\|sponsored\)"\)/);
});

test('Reddit Stash override rejects Reddit QUIC on UDP 443', async () => {
  const override = await readFile(resolve(rootDir, 'Reddit.Translation.stoverride'), 'utf8');
  for (const host of ['gql.reddit.com', 'gql-fed.reddit.com', 'cf.gql-fed.reddit.com']) {
    assert.match(
      override,
      new RegExp(`^  - AND,\\(\\(DOMAIN,${host.replaceAll('.', '\\.') }\\),\\(NETWORK,UDP\\),\\(DST-PORT,443\\)\\),REJECT$`, 'm'),
    );
  }
});
