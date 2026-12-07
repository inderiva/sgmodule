import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('Spotify URL rewrites block observed spclient ad endpoints without hitting normal APIs', async () => {
  const module = await readFile(resolve(rootDir, 'Spotify.Enhance.sgmodule'), 'utf8');
  const rewriteSection = module.split('[URL Rewrite]')[1]?.split(/^\[/m)[0] ?? '';
  const rewriteLines = rewriteSection
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));

  assert.equal(rewriteLines.length, 4);
  const regexes = rewriteLines.map((line) => {
    const [pattern, action] = line.split(/\s+_\s+/);
    assert.equal(action, 'reject-200', `unexpected rewrite action: ${line}`);
    return new RegExp(pattern);
  });

  const matchesAny = (url) => regexes.some((re) => re.test(url));

  for (const adUrl of [
    'https://guc3-spclient.spotify.com:443/ads/v3/ads?slots=preroll',
    'https://guc3-spclient.spotify.com:443/ads/v3/ads?slots=marquee',
    'https://guc3-spclient.spotify.com:443/ads/v3/ads?slots=embedded-playlist',
    'https://spclient.wg.spotify.com/ads/v3/ads',
    'https://spclient.spotify.com/ads/v2/ads?slots=audio',
    'https://guc3-spclient.spotify.com:443/ad-logic/prefetch',
    'https://guc3-spclient.spotify.com:443/ad-logic/v3/config',
    'https://guc3-spclient.spotify.com:443/podcast-ap4p/leavebehinds/ads',
    'https://guc3-spclient.spotify.com:443/podcast-ap4p/leavebehinds/ads?foo=1',
    'https://guc3-spclient.spotify.com:443/sponsoredplaylist/v1/sponsored',
  ]) {
    assert.equal(matchesAny(adUrl), true, `expected ad URL to match: ${adUrl}`);
  }

  for (const normalUrl of [
    'https://guc3-spclient.spotify.com:443/extended-metadata/v0/extended-metadata',
    'https://guc3-spclient.spotify.com:443/collection/v2/delta',
    'https://guc3-spclient.spotify.com:443/storage-resolve/v2/files/audio/interactive_prefetch/0/abc',
    'https://guc3-spclient.spotify.com:443/playplay/v1/key/abc',
    'https://guc3-spclient.spotify.com:443/color-lyrics/v2/track/abc',
    'https://guc3-spclient.spotify.com:443/remote-config-resolver/v3/configuration',
    'https://guc3-spclient.spotify.com:443/nebula/v1/configuration/attributes',
    'https://spclient.wg.spotify.com/browsita/v1/browse',
    'https://guc3-spclient.spotify.com.evil.example/ads/v3/ads',
  ]) {
    assert.equal(matchesAny(normalUrl), false, `expected normal URL not to match: ${normalUrl}`);
  }

  // Existing module logic stays intact
  assert.match(module, /^AND,\(\(DOMAIN-SUFFIX,spotify\.com\),\(PROTOCOL,UDP\)\),REJECT$/m);
  assert.match(module, /^DOMAIN,aet\.spotify\.com,REJECT$/m);
  assert.match(module, /^\[Header Rewrite\]$/m);
  assert.match(module, /^\[MITM\]$/m);
  assert.match(module, /^\[Script\]$/m);
});
