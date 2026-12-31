import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const protoScript = 'https://raw.githubusercontent.com/devchristian1337/loon-plugins/refs/heads/main/Scripts/Spotify/spot-proto-ev3.js';
const loonScript = (name) =>
  `https://raw.githubusercontent.com/devchristian1337/loon-plugins/refs/heads/main/Scripts/Spotify/${name}`;

function parseRewrites(module) {
  const rewriteSection = module.split('[URL Rewrite]')[1]?.split(/^\[/m)[0] ?? '';
  return rewriteSection
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => {
      const [pattern, action] = line.split(/\s+_\s+/);
      return { pattern, action, regex: new RegExp(pattern) };
    });
}

function scriptLine(module, name) {
  const line = module.split('\n').find((value) => value.startsWith(`${name} =`));
  assert.ok(line, `missing script ${name}`);
  return {
    line,
    pattern: new RegExp(line.match(/pattern=([^,]+)/)[1]),
    scriptPath: line.match(/script-path=([^,]+)/)[1],
  };
}

function headerPatterns(module) {
  const section = module.split('[Header Rewrite]')[1]?.split(/^\[/m)[0] ?? '';
  return section
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('http-request '))
    .map((line) => new RegExp(line.split(/\s+/)[1]));
}

test('Spotify URL rewrites cover Loon ad and UI endpoints without hitting normal APIs', async () => {
  const module = await readFile(resolve(rootDir, 'Spotify.Enhance.sgmodule'), 'utf8');
  const rewrites = parseRewrites(module);
  assert.equal(rewrites.length, 8);
  const byAction = (action) => rewrites.filter((item) => item.action === action);
  assert.equal(byAction('reject-200').length, 4);
  assert.equal(byAction('reject-dict').length, 4);

  const matches = (url, action) =>
    rewrites.some((item) => item.action === action && item.regex.test(url));

  for (const adUrl of [
    'https://guc3-spclient.spotify.com:443/ads/v3/ads?slots=preroll',
    'https://guc3-spclient.spotify.com:443/ads/v3/ads?slots=marquee',
    'https://guc3-spclient.spotify.com:443/ads/v3/config',
    'https://spclient.wg.spotify.com/ads/v3/ads',
    'https://spclient.spotify.com/ads/v2/ads?slots=audio',
    'https://guc3-spclient.spotify.com:443/ad-logic/prefetch',
    'https://guc3-spclient.spotify.com:443/ad-logic/v3/config',
    'https://guc3-spclient.spotify.com:443/ad-on-app-open',
    'https://guc3-spclient.spotify.com:443/ads-service/ad-on-app-open?x=1',
    'https://spclient.wg.spotify.com/premium-marketing/upsellOffer',
    'https://guc3-spclient.spotify.com:443/podcast-ap4p/leavebehinds/ads',
    'https://guc3-spclient.spotify.com:443/podcast-ap4p/leavebehinds/ads?foo=1',
    'https://guc3-spclient.spotify.com:443/sponsoredplaylist/v1/sponsored',
    'https://guc3-spclient.spotify.com:443/gabo-receiver-service',
  ]) {
    assert.equal(matches(adUrl, 'reject-200'), true, `expected reject-200: ${adUrl}`);
  }

  for (const uiUrl of [
    'https://guc3-spclient.spotify.com:443/pendragon',
    'https://guc3-spclient.spotify.com:443/watch-feed-entrypoints/v1/discovery-from-seed',
    'https://guc3-spclient.spotify.com:443/pam-view-service/v1/page',
    'https://guc3-spclient.spotify.com:443/playlist/37i9dQZF1EYkqdzj48dyYq',
  ]) {
    assert.equal(matches(uiUrl, 'reject-dict'), true, `expected reject-dict: ${uiUrl}`);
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
    'https://spclient.wg.spotify.com/casita/v1/home/default',
    'https://guc3-spclient.spotify.com.evil.example/ads/v3/ads',
  ]) {
    assert.equal(matches(normalUrl, 'reject-200'), false, `expected no reject-200: ${normalUrl}`);
    assert.equal(matches(normalUrl, 'reject-dict'), false, `expected no reject-dict: ${normalUrl}`);
  }

  assert.match(module, /^AND,\(\(DOMAIN-SUFFIX,spotify\.com\),\(PROTOCOL,UDP\)\),REJECT$/m);
  assert.match(module, /^DOMAIN,aet\.spotify\.com,REJECT$/m);
  assert.match(module, /^\[Header Rewrite\]$/m);
  assert.match(module, /^\[MITM\]$/m);
  assert.match(module, /^\[Script\]$/m);
});

test('Spotify protobuf routes use the Loon proto script, including split config and attributes', async () => {
  const module = await readFile(resolve(rootDir, 'Spotify.Enhance.sgmodule'), 'utf8');
  const proto = scriptLine(module, 'spotify-proto');
  const config = scriptLine(module, 'spotify-proto-config');
  assert.equal(proto.scriptPath, protoScript);
  assert.equal(config.scriptPath, protoScript);

  const resolver = 'https://guc3-spclient.spotify.com:443/remote-config-resolver/v3/';
  const nebula = 'https://spclient.wg.spotify.com/nebula/v1/configuration/attributes';
  assert.ok(proto.pattern.test('https://spclient.wg.spotify.com/bootstrap/v1/bootstrap'));
  assert.ok(proto.pattern.test('https://guc3-spclient.spotify.com:443/user-customization-service/v1/customize?x=1'));
  assert.ok(!proto.pattern.test(resolver + 'configuration'));

  for (const url of [resolver + 'configuration', resolver + 'configuration?x=1', nebula]) {
    assert.ok(config.pattern.test(url), url);
  }
  for (const url of [
    nebula + '/extra',
    nebula.replace('.com/', '.com.example/'),
    resolver + 'other',
    resolver + 'unauth/configuration',
  ]) {
    assert.ok(!config.pattern.test(url), url);
  }

  const headers = headerPatterns(module);
  assert.equal(headers.length, 2);
  assert.ok(headers.some((regex) => regex.test('https://spclient.wg.spotify.com/user-customization-service/v1/customize')));
  assert.ok(headers.some((regex) => regex.test(resolver + 'configuration')));
  assert.ok(headers.some((regex) => regex.test(nebula)));
  assert.ok(!headers.some((regex) => regex.test(resolver + 'unauth/configuration')));
});

test('Spotify Home, Search and Scroll ads use the Loon response scripts', async () => {
  const module = await readFile(resolve(rootDir, 'Spotify.Enhance.sgmodule'), 'utf8');
  const search = scriptLine(module, 'spotify-search-ads');
  const home = scriptLine(module, 'spotify-home-ads');
  const scroll = scriptLine(module, 'spotify-scroll-ads');
  assert.equal(search.scriptPath, loonScript('spot-NoSearchAd.js'));
  assert.equal(home.scriptPath, loonScript('spot-NoHomeAd.js'));
  assert.equal(scroll.scriptPath, loonScript('spot-NoScrollAd.js'));

  assert.ok(search.pattern.test('https://spclient.wg.spotify.com/browsita/v1/browse'));
  assert.ok(home.pattern.test('https://guc3-spclient.spotify.com:443/casita/v1/home/default'));
  assert.ok(scroll.pattern.test('https://spclient.wg.spotify.com/scrollsita/v1/scroll/spotify'));
  assert.ok(!home.pattern.test('https://spclient.wg.spotify.com/browsita/v1/browse'));
  assert.ok(!search.pattern.test('https://spclient.wg.spotify.com/casita/v1/home/default'));
});

test('Stash Spotify override stays aligned with the Surge module', async () => {
  const sgmodule = await readFile(resolve(rootDir, 'Spotify.Enhance.sgmodule'), 'utf8');
  const stoverride = await readFile(resolve(rootDir, 'Spotify.Enhance.stoverride'), 'utf8');

  assert.match(stoverride, /^\s*-\s*AND,\(\(DOMAIN-SUFFIX,spotify\.com\),\(NETWORK,UDP\)\),REJECT$/m);
  assert.doesNotMatch(stoverride, /PROTOCOL,UDP/);
  assert.match(stoverride, /^\s*-\s*DOMAIN,aet\.spotify\.com,REJECT$/m);
  assert.match(stoverride, /^\s*-\s*spclient\.wg\.spotify\.com$/m);
  assert.match(stoverride, /^\s*-\s*'\*spclient\.spotify\.com'$/m);

  const sgRewrites = parseRewrites(sgmodule);
  for (const { pattern, action } of sgRewrites) {
    assert.ok(
      stoverride.includes(`'${pattern} - ${action}'`),
      `missing Stash url-rewrite: ${pattern} - ${action}`
    );
  }

  const sgHeaders = sgmodule
    .split('[Header Rewrite]')[1]
    .split(/^\[/m)[0]
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('http-request '));
  for (const line of sgHeaders) {
    const [, pattern, , header] = line.split(/\s+/);
    assert.ok(
      stoverride.includes(`'${pattern} request-del ${header}'`),
      `missing Stash header-rewrite: ${pattern} request-del ${header}`
    );
  }

  const expectedScripts = [
    ['spotify-json', 'https://raw.githubusercontent.com/app2smile/rules/master/js/spotify-json.js'],
    ['spotify-search-ads', loonScript('spot-NoSearchAd.js')],
    ['spotify-home-ads', loonScript('spot-NoHomeAd.js')],
    ['spotify-scroll-ads', loonScript('spot-NoScrollAd.js')],
    ['spotify-proto', protoScript],
  ];
  for (const [name, url] of expectedScripts) {
    assert.match(stoverride, new RegExp(`^  ${name}:\\n    url: ${url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm'));
    assert.match(stoverride, new RegExp(`^\\s+name: ${name}$`, 'm'));
  }
  assert.equal((stoverride.match(/^\s+binary-mode: true$/gm) ?? []).length, 5);
  assert.equal((stoverride.match(/^\s+max-size: 5242880$/gm) ?? []).length, 5);
  assert.doesNotMatch(stoverride, /^\s+max-size:\s*0$/m);
});
