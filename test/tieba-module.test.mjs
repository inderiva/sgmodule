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

test('Tieba Stash override targets the protobuf ad payload and ad SDK hosts', async () => {
  const override = await readFile(resolve(rootDir, 'Tieba.NoAds.stoverride'), 'utf8');

  assert.match(override, /^name: '贴吧去广告'$/m);
  assert.match(override, /binary-mode: true/);
  assert.match(override, /require-body: true/);
  assert.match(override, /name: tieba-strip-ad-list/);
  assert.match(override, /https:\/\/raw\.githubusercontent\.com\/inderiva\/sgmodule\/master\/Script\/Tieba\/tieba\.noads\.js/);
  for (const host of ['afd.baidu.com', 'entry-su1.ubixioe.com', 'e-u1.ubixioe.com', 'rpe.xdplt.com', 'clickdsp.meituan.com', 'impdsp.meituan.com']) {
    assert.match(override, new RegExp(`DOMAIN,${host.replaceAll('.', '\\.')},REJECT`));
  }
  const pattern = override.match(/match: '([^']+)'/)[1];
  assert.doesNotThrow(() => new RegExp(pattern));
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
