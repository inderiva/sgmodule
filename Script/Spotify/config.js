// Spotify 9.2.6 returns configuration assignments and account attributes separately.
const adFlags = new Set([
  'enable_ads', 'enable_audio_ads', 'enable_display_ads', 'enable_video_ads',
  'enable_ads_on_podcast', 'enable_leave_behind_ads_card_element',
]);

// Return views into a private copy so unknown fields keep their original encoding.
function fields(bytes) {
  let offset = 0;
  function readUint32() {
    let value = 0;
    for (let shift = 0; shift <= 28 && offset < bytes.length; shift += 7) {
      const byte = bytes[offset++];
      if (shift === 28 && byte > 15) break;
      value += (byte & 127) * 2 ** shift;
      if (byte < 128) return value;
    }
    throw Error('invalid tag or length');
  }

  const result = [];
  while (offset < bytes.length) {
    const tag = readUint32();
    const number = tag >>> 3;
    const wire = tag & 7;
    if (!number) throw Error('invalid field');
    const size = wire === 2 ? readUint32() : 0;
    const start = offset;
    if (wire === 0) {
      while (offset < bytes.length && bytes[offset] >= 128 && offset - start < 9) offset++;
      if (offset >= bytes.length || bytes[offset] >= 128 ||
          (offset - start === 9 && bytes[offset] > 1)) throw Error('invalid varint');
      offset++;
    } else if (wire === 1 || wire === 2 || wire === 5) {
      const fixedSize = wire === 1 ? 8 : 4;
      offset += wire === 2 ? size : fixedSize;
      if (offset > bytes.length) throw Error('truncated field');
    } else {
      throw Error('unsupported wire type');
    }
    result.push({ number, wire, bytes: bytes.subarray(start, offset) });
  }
  return result;
}

function payload(message, number, wire = 2) {
  return message.find(f => f.number === number && f.wire === wire)?.bytes;
}

function nameOf(bytes) {
  return bytes && bytes.length < 100 ? String.fromCharCode(...bytes) : '';
}

function disableBool(message, number) {
  const value = payload(message, number, 0);
  if (value?.length !== 1 || value[0] !== 1) return 0;
  value[0] = 0;
  return 1;
}

function patchConfiguration(message) {
  // ResolveResponse wraps Configuration in field 1. Some responses contain it directly.
  if (message.length === 1 && message[0].number === 1 && message[0].wire === 2) {
    message = fields(message[0].bytes);
  }
  let changed = 0;
  for (const field of message) {
    if (field.number !== 3 || field.wire !== 2) continue;
    const assignment = fields(field.bytes);
    const id = payload(assignment, 1);
    const bool = payload(assignment, 3);
    if (id && bool && adFlags.has(nameOf(payload(fields(id), 2)))) {
      changed += disableBool(fields(bool), 1);
    }
  }
  return changed;
}

function patchAttributes(message) {
  let changed = 0;
  for (const field of message) {
    if (field.number !== 1 || field.wire !== 2) continue;
    const entry = fields(field.bytes);
    const key = nameOf(payload(entry, 1));
    const attribute = payload(entry, 2);
    if (attribute && (key === 'ads' || key === 'allow-advertising-id-transmission')) {
      changed += disableBool(fields(attribute), 2);
    }
  }
  return changed;
}

function handleResponse() {
  const status = Number($response.status ?? $response.statusCode);
  const body = $response.body;
  if (status !== 200 || !(body instanceof Uint8Array || body instanceof ArrayBuffer)) return {};
  const bytes = body instanceof ArrayBuffer ? new Uint8Array(body.slice(0)) : new Uint8Array(body);
  const path = $request.url.split('?')[0].replace(/^https:\/\/[^/]+/, '');
  const message = fields(bytes);
  const changed = path === '/nebula/v1/configuration/attributes'
    ? patchAttributes(message) : patchConfiguration(message);
  console.log('spotify-proto-config ' + path + ' changed=' + changed);
  return changed ? { body: bytes } : {};
}

let result = {};
try {
  result = handleResponse();
} catch (error) {
  console.log('spotify-proto-config pass-through: ' + error.message);
}
$done(result);
