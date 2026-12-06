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

test('FanQieNovel keeps the narrowed ad and log rules', async () => {
  const module = await readFile(resolve(rootDir, 'FanQieNovel.sgmodule'), 'utf8');
  const lines = module.split('\n').map((line) => line.trim());

  assert.match(module, /^#!url=https:\/\/raw\.githubusercontent\.com\/inderiva\/sgmodule\/master\/FanQieNovel\.sgmodule$/m);

  for (const rule of [
    'DOMAIN,log-api.pangolin-sdk-toutiao.com,REJECT',
    'DOMAIN,log0-applog-lf.fqnovel.com,REJECT',
    'DOMAIN,ads3-normal-lf.zijieapi.com,REJECT',
    'DOMAIN,ads5-normal-lf.zijieapi.com,REJECT',
    'DOMAIN,feedback-c.zijieapi.com,REJECT',
    'DOMAIN,mcs.zijieapi.com,REJECT',
    'DOMAIN,mon.toutiaocloud.com,REJECT',
    'DOMAIN,mon.zijieapi.com,REJECT',
    'DOMAIN,mon3-misc-lf.fqnovel.com,REJECT',
    'DOMAIN,mon11-misc-lf.fqnovel.com,REJECT',
    'DOMAIN,rtlog3-applog-lf.fqnovel.com,REJECT',
    'DOMAIN,rtlog5-applog-lf.fqnovel.com,REJECT',
    'DOMAIN,s2s.adjust.cn,REJECT',
    'DOMAIN,timon.zijieapi.com,REJECT',
    'DOMAIN,time.apple.com,DIRECT',
  ]) {
    assert.ok(lines.includes(rule), `missing ${rule}`);
  }

  for (const forbidden of [
    'DOMAIN-KEYWORD,zijieapi',
    'DOMAIN-SUFFIX,bytedance.com,REJECT',
    'DOMAIN-SUFFIX,douyin.com,REJECT',
    'DOMAIN-SUFFIX,ecombdapi.com,REJECT',
    'DOMAIN-SUFFIX,ecombdimg.com,REJECT',
    'DOMAIN-SUFFIX,fqnovel.com,REJECT',
    'DOMAIN-SUFFIX,snssdk.com,REJECT',
    'DOMAIN-SUFFIX,zijieapi.com,REJECT',
  ]) {
    assert.equal(module.includes(forbidden), false, `unexpected broad rule: ${forbidden}`);
  }

  for (const host of [
    'api5-normal-lf.fqnovel.com',
    'api5-normal-sinfonlinec.fqnovel.com',
    'is.snssdk.com',
    'mssdk3-normal-lf.zijieapi.com',
    'pitaya.bytedance.com',
    'tnc0-aliec2.zijieapi.com',
    'webcast5-open-lf.douyin.com',
  ]) {
    assert.equal(lines.includes(`DOMAIN,${host},REJECT`), false, `must not reject host over TCP: ${host}`);
  }
});

test('FanQieNovel forces Fanqie and ByteDance hosts off QUIC and blocks external UDP 53', async () => {
  const module = await readFile(resolve(rootDir, 'FanQieNovel.sgmodule'), 'utf8');
  const ruleSection = module.split('[Rule]')[1]?.split(/^\[/m)[0] ?? '';
  const ruleLines = ruleSection.split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('#'));

  for (const line of ruleLines) {
    if (line.startsWith('AND,')) {
      assert.equal(hasBalancedParens(line), true, `unbalanced parens: ${line}`);
      assert.match(line, /,(DIRECT|REJECT|REJECT-DROP)$/, `unexpected policy: ${line}`);
    }
  }

  for (const suffix of [
    'fqnovel.com',
    'fanqienovel.com',
    'zijieapi.com',
    'snssdk.com',
    'bytedance.com',
    'bdurl.net',
    'byteimg.com',
    'pstatp.com',
    'pangolin-sdk-toutiao.com',
    'pglstatp-toutiao.com',
  ]) {
    assert.ok(
      ruleLines.includes(`AND,((DOMAIN-SUFFIX,${suffix}),(PROTOCOL,UDP),(DEST-PORT,443)),REJECT`),
      `missing QUIC reject for suffix: ${suffix}`,
    );
  }
  assert.ok(
    ruleLines.includes('AND,((DOMAIN,webcast5-open-lf.douyin.com),(PROTOCOL,UDP),(DEST-PORT,443)),REJECT'),
    'missing QUIC reject for webcast5-open-lf.douyin.com',
  );

  const externalDnsRejectIdx = ruleLines.indexOf('AND,((PROTOCOL,UDP),(DEST-PORT,53)),REJECT-DROP');
  assert.ok(externalDnsRejectIdx > 0, 'missing external UDP 53 reject-drop rule');

  for (const cidr of [
    'IP-CIDR,10.0.0.0/8,no-resolve',
    'IP-CIDR,127.0.0.0/8,no-resolve',
    'IP-CIDR,169.254.0.0/16,no-resolve',
    'IP-CIDR,172.16.0.0/12,no-resolve',
    'IP-CIDR,192.168.0.0/16,no-resolve',
    'IP-CIDR6,::1/128,no-resolve',
    'IP-CIDR6,fc00::/7,no-resolve',
    'IP-CIDR6,fe80::/10,no-resolve',
  ]) {
    const idx = ruleLines.indexOf(`AND,((PROTOCOL,UDP),(DEST-PORT,53),(${cidr})),DIRECT`);
    assert.ok(idx >= 0 && idx < externalDnsRejectIdx, `LAN UDP 53 bypass must precede reject: ${cidr}`);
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
