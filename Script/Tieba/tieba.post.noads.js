(function () {
  'use strict';

  const adMarker = toAscii('ad_source_type');
  const adCommonMarker = toAscii('ad_common');

  function toAscii(value) {
    const output = new Uint8Array(value.length);
    for (let i = 0; i < value.length; i += 1) output[i] = value.charCodeAt(i);
    return output;
  }

  function includesBytes(body, needle) {
    outer: for (let i = 0; i <= body.length - needle.length; i += 1) {
      for (let j = 0; j < needle.length; j += 1) {
        if (body[i + j] !== needle[j]) continue outer;
      }
      return true;
    }
    return false;
  }

  function containsAdMarker(body) {
    return includesBytes(body, adMarker) || includesBytes(body, adCommonMarker);
  }

  function readVarint(body, start, end) {
    let value = 0;
    let shift = 0;
    for (let i = start; i < end && i < start + 10; i += 1) {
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

  function parseMessage(body, start, end) {
    const fields = [];
    let cursor = start;
    while (cursor < end) {
      const tagStart = cursor;
      const tag = readVarint(body, cursor, end);
      if (!tag || tag.value === 0) return null;
      cursor = tag.end;
      const field = Math.floor(tag.value / 8);
      const wire = tag.value % 8;
      if (field <= 0 || wire === 3 || wire === 4 || wire > 5) return null;
      if (wire === 0) {
        const value = readVarint(body, cursor, end);
        if (!value) return null;
        cursor = value.end;
        fields.push({ tagStart, tagEnd: cursor, contentStart: cursor, contentEnd: cursor, wire });
      } else if (wire === 1) {
        if (cursor + 8 > end) return null;
        cursor += 8;
        fields.push({ tagStart, tagEnd: cursor, contentStart: cursor - 8, contentEnd: cursor, wire });
      } else if (wire === 5) {
        if (cursor + 4 > end) return null;
        cursor += 4;
        fields.push({ tagStart, tagEnd: cursor, contentStart: cursor - 4, contentEnd: cursor, wire });
      } else if (wire === 2) {
        const length = readVarint(body, cursor, end);
        if (!length || length.end + length.value > end) return null;
        const lengthStart = cursor;
        const contentStart = length.end;
        const contentEnd = contentStart + length.value;
        cursor = contentEnd;
        fields.push({ tagStart, tagEnd: lengthStart, lengthStart, contentStart, contentEnd, wire });
      }
    }
    return cursor === end ? fields : null;
  }

  function isAdContainer(body, fields) {
    if (!fields || fields.length === 0) return false;
    let adCards = 0;
    for (const item of fields) {
      if (item.wire !== 2 || item.tagEnd - item.tagStart < 1 || item.tagStart >= body.length) return false;
      const tag = readVarint(body, item.tagStart, item.tagEnd);
      if (!tag || tag.value !== 10) return false;
      if (includesBytes(body.subarray(item.contentStart, item.contentEnd), adMarker)) adCards += 1;
    }
    return adCards > 0;
  }

  function isAdField(body, item, depth) {
    if (depth < 1 || item.wire !== 2) return false;
    const tag = readVarint(body, item.tagStart, item.tagEnd);
    if (!tag || ![1, 3, 4, 33].includes(Math.floor(tag.value / 8))) return false;
    return containsAdMarker(body.subarray(item.contentStart, item.contentEnd));
  }

  function transformMessage(body, start, end, depth) {
    if (depth > 8) return null;
    const fields = parseMessage(body, start, end);
    if (!fields) return null;
    let changed = false;
    const chunks = [];
    for (const item of fields) {
      const tagBytes = body.subarray(item.tagStart, item.tagEnd);
      const lengthBytes = item.wire === 2 ? body.subarray(item.tagEnd, item.contentStart) : null;
      if (item.wire !== 2) {
        chunks.push(body.subarray(item.tagStart, item.tagEnd));
        if (item.wire === 0) continue;
        chunks.push(body.subarray(item.contentStart, item.contentEnd));
        continue;
      }
      const content = body.subarray(item.contentStart, item.contentEnd);
      if (isAdField(body, item, depth)) {
        changed = true;
        continue;
      }
      const childFields = parseMessage(body, item.contentStart, item.contentEnd);
      if (isAdContainer(body, childFields)) {
        chunks.push(tagBytes, new Uint8Array([0]));
        changed = true;
        continue;
      }
      const nested = transformMessage(body, item.contentStart, item.contentEnd, depth + 1);
      if (nested) {
        chunks.push(tagBytes, new Uint8Array(writeVarint(nested.length)), nested);
        changed = true;
      } else {
        chunks.push(tagBytes, lengthBytes, content);
      }
    }
    if (!changed) return null;
    let size = 0;
    for (const chunk of chunks) size += chunk.length;
    const output = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { output.set(chunk, offset); offset += chunk.length; }
    return output;
  }

  const input = $response.body;
  if (!(input instanceof Uint8Array)) { $done({}); return; }
  const body = transformMessage(input, 0, input.length, 0);
  $done(body ? { body } : {});
})();
