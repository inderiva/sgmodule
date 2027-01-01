import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('Douyin network override forces unstable CDN QUIC traffic back to TCP', async () => {
  const override = await readFile(resolve(rootDir, 'Douyin.Network.stoverride'), 'utf8');

  assert.match(override, /^name: '抖音网络稳定'$/m);
  assert.match(override, /DOMAIN-SUFFIX,douyinpic\.com/);
  assert.match(override, /DOMAIN-SUFFIX,douyinvod\.com/);
  assert.match(override, /NETWORK,UDP/);
  assert.match(override, /DST-PORT,443/);
  assert.equal((override.match(/AND,/g) ?? []).length, 2);
});
