import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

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

test('Spotify 9.2.6 config responses use the bundled handler for the observed routes', async () => {
  const module = await readFile(resolve(rootDir, 'Spotify.Enhance.sgmodule'), 'utf8');
  const script = module.split('\n').find(line => line.startsWith('spotify-proto-config ='));
  const pattern = new RegExp(script.match(/pattern=([^,]+)/)[1]);
  const scriptPath = script.match(/script-path=https:\/\/raw\.githubusercontent\.com\/inderiva\/sgmodule\/master\/(.+)$/)[1];
  const code = await readFile(resolve(rootDir, scriptPath), 'utf8');
  const resolver = 'https://guc3-spclient.spotify.com:443/remote-config-resolver/v3/';
  const nebula = 'https://spclient.wg.spotify.com/nebula/v1/configuration/attributes';
  for (const url of [resolver + 'configuration', resolver + 'unauth/configuration?x=1', nebula]) {
    assert.ok(pattern.test(url));
  }
  for (const url of [nebula + '/extra', nebula.replace('.com/', '.com.example/'), resolver + 'other']) {
    assert.ok(!pattern.test(url));
  }

  function field(number, data) {
    const bytes = Buffer.from(data);
    assert.ok(bytes.length < 16384);
    const size = bytes.length < 128 ? [bytes.length] : [(bytes.length & 127) | 128, bytes.length >> 7];
    return Buffer.concat([Buffer.from([number * 8 + 2, ...size]), bytes]);
  }
  function assignment(name, value, scope = 'ios') {
    const id = field(1, Buffer.concat([field(1, scope), field(2, name)]));
    return field(3, Buffer.concat([id, field(3, value === undefined ? [] : [8, value])]));
  }
  function attribute(name, value) {
    return field(1, Buffer.concat([field(1, name), field(2, [16, value])]));
  }
  function run(url, body, status = 200) {
    const input = Uint8Array.from(body);
    let output;
    runInNewContext(code, {
      Uint8Array, ArrayBuffer,
      $request: { url }, $response: { status, body: input },
      $done(result) { output = result.body; },
    });
    assert.deepEqual(Buffer.from(input), body);
    return output && Buffer.from(output);
  }

  const config = value => Buffer.concat([assignment('enable_display_ads', value), assignment('other', 1)]);
  const authenticated = resolver + 'configuration';
  const updated = run(authenticated, config(1));
  assert.deepEqual(updated.subarray(0, config(0).length), config(0));
  const defaults = updated.subarray(config(0).length);
  const cta = assignment('is_promo_cta_enabled', undefined, 'ios-reinventfree-contextualupsellpremiumpromo-impl');
  assert.ok(defaults.includes(cta));
  assert.deepEqual(run(authenticated, field(1, config(1))), field(1, updated));
  assert.equal(run(authenticated, updated), undefined);
  assert.equal(run(authenticated, field(1, updated)), undefined);
  assert.equal(run(authenticated, field(2, 'error')), undefined);
  const existing = assignment('is_promo_cta_enabled', 1, 'ios-reinventfree-contextualupsellpremiumpromo-impl');
  const merged = run(authenticated, Buffer.concat([config(0), existing]));
  assert.ok(!merged.includes(cta));
  assert.ok(merged.includes(assignment('is_promo_cta_enabled', 0, 'ios-reinventfree-contextualupsellpremiumpromo-impl')));
  assert.ok(run(authenticated, assignment('is_promo_cta_enabled', 0, 'other-scope')).includes(cta));
  assert.deepEqual(run(resolver + 'unauth/configuration', config(1)), config(0));
  const promotions = value => Buffer.concat([
    assignment('show_premium_upsell', value),
    assignment('enable_promotions_on_home', value),
    assignment('ad_on_app_open_enabled', value),
    assignment('show_popup', 1),
  ]);
  assert.deepEqual(run(authenticated, promotions(1)), Buffer.concat([promotions(0), defaults]));
  assert.equal(run(resolver + 'unauth/configuration', promotions(0)), undefined);
  const attributes = value => Buffer.concat([attribute('ads', value), attribute('other', 1)]);
  assert.deepEqual(run(nebula, attributes(1)), attributes(0));
  assert.equal(run(nebula, attributes(0)), undefined);
  assert.equal(run(nebula, attributes(1), 304), undefined);
  assert.equal(run(nebula, Buffer.concat([attributes(1), Buffer.from([10, 4, 0])])), undefined);
});
