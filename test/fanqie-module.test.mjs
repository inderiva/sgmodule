import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function hasBalancedParens(line) {
  let depth = 0;
  for (const ch of line) {
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if (depth < 0) return false;
  }
  return depth === 0;
}

function wildcardToRegExp(pattern) {
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '[^.]*');
  return new RegExp(`^${escaped}$`);
}

test('FanQieNovel keeps the narrowed ad and log rules without redundant entries', async () => {
  const module = await readFile(resolve(rootDir, 'FanQieNovel.sgmodule'), 'utf8');
  const lines = module.split('\n').map((line) => line.trim());

  assert.match(module, /^#!url=https:\/\/raw\.githubusercontent\.com\/inderiva\/sgmodule\/master\/FanQieNovel\.sgmodule$/m);

  for (const rule of [
    'DOMAIN-WILDCARD,log-api.pangolin-sdk-toutiao*.com,REJECT',
    'DOMAIN-WILDCARD,log*-applog-*.fqnovel.com,REJECT',
    'DOMAIN,ichannel.snssdk.com,REJECT',
    'DOMAIN,vas.snssdk.com,REJECT',
    'DOMAIN-WILDCARD,ads*-normal*.zijieapi.com,REJECT',
    'DOMAIN-WILDCARD,ads*-normal*.snssdk.com,REJECT',
    'DOMAIN-WILDCARD,ads*-normal*.fqnovel.com,REJECT',
    'DOMAIN-WILDCARD,p*-ad-sign.byteimg.com,REJECT',
    'DOMAIN,feedback-c.zijieapi.com,REJECT',
    'DOMAIN,mcs.zijieapi.com,REJECT',
    'DOMAIN,mon.toutiaocloud.com,REJECT',
    'DOMAIN,mon.zijieapi.com,REJECT',
    'DOMAIN-WILDCARD,mon*-misc-*.fqnovel.com,REJECT',
    'DOMAIN-WILDCARD,rtlog*-applog-*.fqnovel.com,REJECT',
    'DOMAIN,s2s.adjust.cn,REJECT',
    'DOMAIN,timon.zijieapi.com,REJECT',
    'DOMAIN-WILDCARD,*default.ixigua.com,REJECT',
    'DOMAIN-WILDCARD,*novelapp.ixigua.com,REJECT',
    'DOMAIN-WILDCARD,*-novelapp.fqnovelvod.com,REJECT',
    'DOMAIN,time.apple.com,DIRECT',
  ]) {
    assert.ok(lines.includes(rule), `missing ${rule}`);
  }

  const wildcardMatchers = lines
    .filter((line) => line.startsWith('DOMAIN-WILDCARD,') && line.endsWith(',REJECT'))
    .map((line) => wildcardToRegExp(line.slice('DOMAIN-WILDCARD,'.length, -',REJECT'.length)));

  for (const host of [
    'p6-ad-sign.byteimg.com',
    'p9-ad-sign.byteimg.com',
    'ads3-normal-lf.zijieapi.com',
    'ads5-normal-lf.zijieapi.com',
    'log-api.pangolin-sdk-toutiao.com',
    'log0-applog-lf.fqnovel.com',
    'mon3-misc-lf.fqnovel.com',
    'mon11-misc-lf.fqnovel.com',
    'rtlog3-applog-lf.fqnovel.com',
    'rtlog5-applog-lf.fqnovel.com',
    'v6-novelapp.ixigua.com',
    'v5-novelapp.fqnovelvod.com',
  ]) {
    assert.ok(wildcardMatchers.some((re) => re.test(host)), `wildcard rules must still cover: ${host}`);
    assert.equal(lines.includes(`DOMAIN,${host},REJECT`), false, `redundant exact rule covered by wildcard: ${host}`);
  }

  for (const adsSetHost of [
    'i.snssdk.com',
    'dig.bdurl.net',
    'mcs.snssdk.com',
    'sf3-ttcdn-tos.pstatp.com',
  ]) {
    assert.equal(lines.includes(`DOMAIN,${adsSetHost},REJECT`), false, `redundant rule already in geosite-category-ads-all: ${adsSetHost}`);
  }

  for (const forbidden of [
    'DOMAIN-KEYWORD,zijieapi',
    'DOMAIN-SUFFIX,bdcgslb.com,REJECT',
    'DOMAIN-SUFFIX,bytedance.com,REJECT',
    'DOMAIN-SUFFIX,douyin.com,REJECT',
    'DOMAIN-SUFFIX,ecombdapi.com,REJECT',
    'DOMAIN-SUFFIX,ecombdimg.com,REJECT',
    'DOMAIN-SUFFIX,fqnovel.com,REJECT',
    'DOMAIN-SUFFIX,snssdk.com,REJECT',
    'DOMAIN-SUFFIX,zijieapi.com,REJECT',
    'DOMAIN,*default.ixigua.com,REJECT',
    'DOMAIN,*novelapp.ixigua.com,REJECT',
    'URL-REGEX,*-default.ixigua.com,REJECT',
  ]) {
    assert.equal(module.includes(forbidden), false, `unexpected broad or invalid rule: ${forbidden}`);
  }

  for (const host of [
    'api5-normal-lf.fqnovel.com',
    'api5-normal-sinfonlinec.fqnovel.com',
    'is.snssdk.com',
    'ma3-normal-hl.zijieapi.com',
    'mssdk3-normal-lf.zijieapi.com',
    'pitaya.bytedance.com',
    'tnc0-aliec2.zijieapi.com',
    'webcast5-open-lf.douyin.com',
  ]) {
    assert.equal(lines.includes(`DOMAIN,${host},REJECT`), false, `must not reject host over TCP: ${host}`);
  }
});

test('FanQieNovel forces Fanqie and ByteDance hosts off QUIC without blocking UDP 53', async () => {
  const module = await readFile(resolve(rootDir, 'FanQieNovel.sgmodule'), 'utf8');
  const ruleSection = module.split('[Rule]')[1]?.split(/^\[/m)[0] ?? '';
  const ruleLines = ruleSection.split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('#'));

  for (const line of ruleLines) {
    if (line.startsWith('AND,')) {
      assert.equal(hasBalancedParens(line), true, `unbalanced parens: ${line}`);
      assert.match(line, /,REJECT$/, `unexpected policy: ${line}`);
    }
  }

  for (const suffix of [
    'fqnovel.com',
    'fqnovelvod.com',
    'fanqienovel.com',
    'zijieapi.com',
    'snssdk.com',
    'bytedance.com',
    'bdurl.net',
    'byteimg.com',
    'pstatp.com',
    'pangolin-sdk-toutiao.com',
  ]) {
    assert.ok(
      ruleLines.includes(`AND,((DOMAIN-SUFFIX,${suffix}),(PROTOCOL,UDP),(DEST-PORT,443)),REJECT`),
      `missing QUIC reject for suffix: ${suffix}`,
    );
  }
  assert.equal(
    ruleLines.some((line) => line.includes('(DOMAIN-SUFFIX,pglstatp-toutiao.com),(PROTOCOL,UDP)')),
    false,
    'must not keep dead UDP rule shadowed by DOMAIN-SUFFIX,pglstatp-toutiao.com,REJECT',
  );
  assert.ok(
    ruleLines.includes('AND,((DOMAIN,webcast5-open-lf.douyin.com),(PROTOCOL,UDP),(DEST-PORT,443)),REJECT'),
    'missing QUIC reject for webcast5-open-lf.douyin.com',
  );
  assert.equal(ruleLines.some((line) => line.includes('DEST-PORT,53')), false, 'must not include global UDP 53 rules');
});

test('FanQieNovel URL rewrite and URL-REGEX patterns are valid and cover Pangolin variants', async () => {
  const module = await readFile(resolve(rootDir, 'FanQieNovel.sgmodule'), 'utf8');
  const ruleSection = module.split('[Rule]')[1]?.split(/^\[/m)[0] ?? '';
  const rewriteSection = module.split('[URL Rewrite]')[1]?.split(/^\[/m)[0] ?? '';

  for (const line of ruleSection.split('\n').map((l) => l.trim()).filter((l) => l.startsWith('URL-REGEX,'))) {
    const pattern = line.slice('URL-REGEX,'.length, line.lastIndexOf(','));
    assert.doesNotThrow(() => new RegExp(pattern), `invalid URL-REGEX: ${line}`);
  }

  const rewritePatterns = rewriteSection
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => l.split(/\s+/)[0]);

  const regexes = rewritePatterns.map((p) => {
    assert.doesNotThrow(() => new RegExp(p), `invalid URL Rewrite regex: ${p}`);
    return new RegExp(p);
  });

  for (const url of [
    'https://api-access.pangolin-sdk-toutiao.com/api/ad/union/sdk/get_ads/',
    'https://api-access.pangolin-sdk-toutiao1.com/api/ad/union/sdk/get_ads/',
    'https://api-access.pangolin-sdk-toutiao-b.com/api/ad/union/sdk/stats/',
  ]) {
    assert.ok(regexes.some((re) => re.test(url)), `rewrite did not match: ${url}`);
  }
});

test('FanQieNovel excludes the four MITM hosts that break verification', async () => {
  const module = await readFile(resolve(rootDir, 'FanQieNovel.sgmodule'), 'utf8');
  const mitm = module.split('\n').find((line) => line.startsWith('hostname = %APPEND%'));

  assert.ok(mitm, 'missing MITM hostname list');
  for (const excluded of [
    '-log-api.pangolin-sdk-toutiao.com',
    '-guide-acs.m.taobao.com',
    '-tnc0-alisc1.zijieapi.com',
    '-tnc0-aliec2.zijieapi.com',
  ]) {
    assert.ok(mitm.includes(excluded), `missing MITM exclusion: ${excluded}`);
  }
});

test('Stash FanQieNovel override stays aligned with the Surge module', async () => {
  const sgmodule = await readFile(resolve(rootDir, 'FanQieNovel.sgmodule'), 'utf8');
  const stoverride = await readFile(resolve(rootDir, 'FanQieNovel.stoverride'), 'utf8');

  assert.doesNotMatch(stoverride, /PROTOCOL,UDP|DEST-PORT/);

  const sgRuleSection = sgmodule.split('[Rule]')[1]?.split(/^\[/m)[0] ?? '';
  const sgRules = sgRuleSection.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));

  for (const line of sgRules) {
    if (line.startsWith('URL-REGEX,')) {
      const pattern = line.slice('URL-REGEX,'.length, line.lastIndexOf(','));
      assert.ok(stoverride.includes(`'${pattern} - reject'`), `missing url-rewrite for ${line}`);
    } else if (line.startsWith('AND,')) {
      const stashRule = line.replaceAll('(PROTOCOL,UDP)', '(NETWORK,UDP)').replaceAll('(DEST-PORT,', '(DST-PORT,');
      assert.ok(stoverride.includes(`- ${stashRule}`), `missing Stash AND rule: ${stashRule}`);
    } else {
      assert.ok(stoverride.includes(`- ${line}`), `missing Stash rule: ${line}`);
    }
  }

  const sgRewrites = (sgmodule.split('[URL Rewrite]')[1]?.split(/^\[/m)[0] ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));
  for (const line of sgRewrites) {
    const [pattern, action] = line.split(/\s+_\s+/);
    assert.ok(stoverride.includes(`'${pattern} - ${action}'`), `missing Stash url-rewrite: ${pattern} - ${action}`);
  }

  const mitmLine = sgmodule.split('\n').find((line) => line.startsWith('hostname = %APPEND%'));
  const mitmHosts = mitmLine.slice('hostname = %APPEND%'.length).split(',').map((h) => h.trim()).filter(Boolean);
  for (const host of mitmHosts) {
    assert.ok(
      stoverride.includes(`- ${host}`) || stoverride.includes(`- '${host}'`),
      `missing Stash MITM host: ${host}`,
    );
  }
});
