import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import test from 'node:test';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function encodeVarint(value) {
  const bytes = [];
  do {
    let byte = value % 128;
    value = Math.floor(value / 128);
    if (value > 0) byte |= 0x80;
    bytes.push(byte);
  } while (value > 0);
  return Buffer.from(bytes);
}

async function runRequestScript(body, headers = {}) {
  const source = await readFile(resolve(rootDir, 'Script/Tieba/tieba.noads.js'), 'utf8');
  let result;
  vm.runInNewContext(source, {
    Uint8Array,
    Math,
    $request: { body: new Uint8Array(body), headers },
    $done: (value) => {
      result = value;
    },
  });
  return result;
}

async function runResponseScript(body, headers = {}) {
  const source = await readFile(resolve(rootDir, 'Script/Tieba/tieba.post.noads.js'), 'utf8');
  let result;
  vm.runInNewContext(source, {
    Uint8Array,
    Math,
    $response: { body: new Uint8Array(body), headers },
    $done: (value) => {
      result = value;
    },
  });
  return result;
}

function encodeField(fieldNumber, payload) {
  const tag = encodeVarint(fieldNumber * 8 + 2);
  return Buffer.concat([tag, encodeVarint(payload.length), payload]);
}

test('Tieba Stash override targets the protobuf ad payload and ad SDK hosts', async () => {
  const override = await readFile(resolve(rootDir, 'Tieba.NoAds.stoverride'), 'utf8');

  assert.match(override, /^name: '贴吧去广告'$/m);
  assert.match(override, /binary-mode: true/);
  assert.match(override, /require-body: true/);
  assert.match(override, /name: tieba-strip-ad-list/);
  assert.match(override, /https:\/\/raw\.githubusercontent\.com\/inderiva\/sgmodule\/master\/Script\/Tieba\/tieba\.noads\.js/);
  assert.match(override, /name: tieba-strip-post-ads/);
  assert.match(override, /type: response/);
  assert.match(override, /max-size: 5242880/);
  assert.match(override, /https:\/\/raw\.githubusercontent\.com\/inderiva\/sgmodule\/master\/Script\/Tieba\/tieba\.post\.noads\.js/);
  assert.match(override, /getFeedAd/);
  assert.match(override, /adBid/);
  assert.match(override, /cmd=309754/);
  assert.match(override, /cmd=309757/);
  for (const host of ['entry-su1.ubixioe.com', 'e-u1.ubixioe.com', 'rpe.xdplt.com', 'clickdsp.meituan.com', 'impdsp.meituan.com']) {
    assert.match(override, new RegExp(`DOMAIN,${host.replaceAll('.', '\\.')},REJECT`));
  }
  assert.doesNotMatch(override, /DOMAIN,afd\.baidu\.com,REJECT/);
  const patterns = [...override.matchAll(/match: '([^']+)'/g)].map((match) => match[1]);
  assert.equal(patterns.length, 2);
  const requestPattern = new RegExp(patterns[0]);
  const responsePattern = new RegExp(patterns[1]);
  assert.equal(requestPattern.test('https://tiebac.baidu.com/c/f/frs/page?cmd=301001&format=protobuf'), true);
  for (const url of [
    'https://tiebac.baidu.com/c/f/frs/page?cmd=301001&format=protobuf',
    'https://tiebac.baidu.com/c/f/pb/firstPage?cmd=309751&format=protobuf',
    'https://tiebac.baidu.com/c/f/pb/page?cmd=309751&format=protobuf',
    'https://tiebac.baidu.com/c/f/ad/getFeedAd?cmd=309754&format=protobuf',
    'https://tiebac.baidu.com/c/b/ad/adBid?cmd=309757&format=protobuf',
  ]) {
    assert.equal(responsePattern.test(url), true, url);
  }
});

test('Tieba request script replaces the protobuf ad list with an empty list', async () => {
  const adList = Buffer.from(`W3siYWRUeXBlIjoiMCIs${'A'.repeat(40)}In1d`);
  const body = Buffer.concat([
    Buffer.from('multipart-prefix'),
    Buffer.from([0xf2, 0x04]),
    encodeVarint(adList.length),
    adList,
    Buffer.from([0x92, 0x05, 0x00]),
  ]);
  const result = await runRequestScript(body, { 'content-length': String(body.length) });
  assert.ok(result?.body instanceof Uint8Array);
  const output = Buffer.from(result.body);
  assert.equal(output.includes(Buffer.from('W3siYWRUeXBl')), false);
  assert.equal(output.includes(Buffer.from('W10=')), true);
  assert.equal(output[output.indexOf(Buffer.from([0xf2, 0x04])) + 2], 4);
  assert.equal(result.headers['content-length'], String(output.length));
});

test('Tieba request script leaves requests without ad metadata unchanged', async () => {
  const body = Buffer.from('ordinary protobuf request');
  const result = await runRequestScript(body);
  assert.equal(Object.keys(result).length, 0);
});

test('Tieba response script removes nested protobuf ad containers', async () => {
  const adCard = encodeField(29, Buffer.from('ad_source_type'));
  const adContainer = Buffer.concat([
    encodeField(1, adCard),
    encodeField(1, adCard),
  ]);
  const body = encodeField(2, encodeField(33, adContainer));
  const result = await runResponseScript(body, { 'content-length': String(body.length) });

  assert.ok(result?.body instanceof Uint8Array);
  const output = Buffer.from(result.body);
  assert.ok(output.length < body.length);
  assert.equal(output.includes(Buffer.from('ad_source_type')), false);
  assert.equal(output[0], 0x12);
  assert.equal(result.headers, undefined);
});

test('Tieba response script removes feed and bid ad messages', async () => {
  const feedAd = encodeField(2, Buffer.concat([
    encodeField(3, encodeField(30, Buffer.from('ad_common'))),
    encodeField(4, encodeField(30, Buffer.from('ad_common'))),
  ]));
  const feedResult = await runResponseScript(feedAd);
  assert.ok(feedResult?.body instanceof Uint8Array);
  assert.equal(Buffer.from(feedResult.body).includes(Buffer.from('ad_common')), false);

  const bidAd = encodeField(2, Buffer.concat([
    encodeField(1, encodeField(29, Buffer.from('ad_source_type'))),
    encodeField(3, Buffer.from('metadata')),
  ]));
  const bidResult = await runResponseScript(bidAd);
  assert.ok(bidResult?.body instanceof Uint8Array);
  const bidOutput = Buffer.from(bidResult.body);
  assert.equal(bidOutput.includes(Buffer.from('ad_source_type')), false);
  assert.equal(bidOutput.includes(Buffer.from('metadata')), true);
});
