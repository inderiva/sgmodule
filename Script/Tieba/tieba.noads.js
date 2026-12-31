(function () {
  'use strict';

  const marker = toAscii('W3siYWRUeXBlIjoiMCIs');
  const emptyAdList = toAscii('W10=');
  const base64Bytes = new Uint8Array(256);
  for (let i = 0; i < base64Bytes.length; i += 1) base64Bytes[i] = 0;
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/='.split('').forEach((ch) => {
    base64Bytes[ch.charCodeAt(0)] = 1;
  });

  function toAscii(value) {
    const output = new Uint8Array(value.length);
    for (let i = 0; i < value.length; i += 1) output[i] = value.charCodeAt(i);
    return output;
  }

  function findBytes(body, needle) {
    outer: for (let i = 0; i <= body.length - needle.length; i += 1) {
      for (let j = 0; j < needle.length; j += 1) {
        if (body[i + j] !== needle[j]) continue outer;
      }
      return i;
    }
    return -1;
  }

  function readVarint(body, start, end) {
    let value = 0;
    let shift = 0;
    for (let i = start; i < end && i < start + 5; i += 1) {
      const byte = body[i];
      value += (byte & 0x7f) * (2 ** shift);
      if ((byte & 0x80) === 0) return { value, end: i + 1 };
      shift += 7;
    }
    return null;
  }

  function writeVarint(value) {
    const output = [];
    do {
      let byte = value % 128;
      value = Math.floor(value / 128);
      if (value > 0) byte |= 0x80;
      output.push(byte);
    } while (value > 0);
    return output;
  }

  function stripAdList(body) {
    if (!(body instanceof Uint8Array)) return null;
    const start = findBytes(body, marker);
    if (start < 0) return null;

    let end = start;
    while (end < body.length && base64Bytes[body[end]] === 1) end += 1;
    const oldLength = end - start;
    let lengthStart = -1;
    for (let candidate = start - 1; candidate >= Math.max(0, start - 5); candidate -= 1) {
      const parsed = readVarint(body, candidate, start);
      if (parsed && parsed.end === start && parsed.value === oldLength) {
        lengthStart = candidate;
        break;
      }
    }
    if (lengthStart < 0) return null;

    const lengthBytes = writeVarint(emptyAdList.length);
    const output = new Uint8Array(body.length - (start - lengthStart) - oldLength + lengthBytes.length + emptyAdList.length);
    let offset = 0;
    output.set(body.subarray(0, lengthStart), offset);
    offset += lengthStart;
    output.set(lengthBytes, offset);
    offset += lengthBytes.length;
    output.set(emptyAdList, offset);
    offset += emptyAdList.length;
    output.set(body.subarray(end), offset);
    return output;
  }

  const body = stripAdList($request.body);
  if (!body) {
    $done({});
    return;
  }

  const headers = { ...($request.headers || {}) };
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === 'content-length') headers[key] = String(body.length);
  }
  $done({ body, headers });
})();
