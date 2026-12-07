// Spotify 9.2.6 returns configuration assignments and account attributes separately.
const disabledDisplayFlags = new Set([
  'enable_ads', 'enable_audio_ads', 'enable_display_ads', 'enable_video_ads',
  'enable_ads_on_podcast', 'enable_leave_behind_ads_card_element',
  'enable_premium_upsell', 'show_premium_upsell', 'enable_upsell', 'show_upsell',
  'enable_home_upsell', 'enable_search_upsell', 'is_promo_cta_enabled',
  'enable_promotions_on_home', 'enable_promotions_on_search',
  'show_time_cap_upsell_with_premium_badge', 'music_video_upsell_enabled',
  'enable_video_time_cap_upsell', 'enable_video_time_cap_upsell_on_search',
  'is_gbb_upsell_enabled', 'should_show_pigeon_upsell',
  'is_ad_on_app_open_enabled', 'ad_on_app_open_enabled', 'adonappopen_enabled',
]);

// Upstream forceBool rules for promotion UI. The scope is part of the assignment ID.
const promotionDefaults = [
  ['ios-reinventfree-contextualupsellpremiumpromo-impl', 'is_promo_cta_enabled'],
  ['ios-reinventfree-contextualupsellpremiumpromo-impl', 'show_time_cap_upsell_with_premium_badge'],
  ['ios-reinventfree-controllerui-impl', 'enable_video_time_cap_upsell'],
  ['ios-reinventfree-controllerui-impl', 'enable_video_time_cap_upsell_on_search'],
  ['ios-reinventfree-timecappivot-impl', 'music_video_upsell_enabled'],
  ['ios-settings-mediaqualitypageplugin-impl', 'is_gbb_upsell_enabled'],
  ['ios-settings-mediaqualitypageplugin-impl', 'should_show_pigeon_upsell'],
];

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

function joinBytes(parts) {
  const joined = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    joined.set(part, offset);
    offset += part.length;
  }
  return joined;
}

function lengthDelimited(number, bytes) {
  const header = [number * 8 + 2];
  let length = bytes.length;
  while (length >= 128) {
    header.push((length % 128) + 128);
    length = Math.floor(length / 128);
  }
  header.push(length);
  return joinBytes([header, bytes]);
}

function disabledAssignment(scope, name) {
  // Scope and name are ASCII literals. An empty BoolValue represents false.
  const ascii = text => Uint8Array.from(text, char => char.charCodeAt(0));
  const id = joinBytes([lengthDelimited(1, ascii(scope)), lengthDelimited(2, ascii(name))]);
  return lengthDelimited(3, joinBytes([lengthDelimited(1, id), [26, 0]]));
}

function patchConfiguration(bytes, fillDefaults) {
  const envelope = fields(bytes);
  const wrapped = envelope.length === 1 && envelope[0].number === 1 && envelope[0].wire === 2;
  const config = wrapped ? envelope[0].bytes : bytes;
  const message = wrapped ? fields(config) : envelope;
  const present = new Set();
  let changed = 0;
  for (const field of message) {
    if (field.number !== 3 || field.wire !== 2) continue;
    const assignment = fields(field.bytes);
    const id = payload(assignment, 1);
    if (!id) return { changed: 0 };
    const parts = fields(id);
    const scope = payload(parts, 1);
    const name = payload(parts, 2);
    if (!scope?.length || !name?.length) return { changed: 0 };
    const flag = nameOf(name);
    present.add(nameOf(scope) + '.' + flag);
    const bool = payload(assignment, 3);
    if (bool && disabledDisplayFlags.has(flag)) changed += disableBool(fields(bool), 1);
  }

  if (fillDefaults && present.size) {
    const missing = promotionDefaults.filter(([scope, name]) => !present.has(scope + '.' + name));
    if (missing.length) {
      const extended = joinBytes([config, ...missing.map(([scope, name]) => disabledAssignment(scope, name))]);
      return { changed: changed + missing.length, body: wrapped ? lengthDelimited(1, extended) : extended };
    }
  }
  return { changed, body: bytes };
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
  const result = path === '/nebula/v1/configuration/attributes'
    ? { changed: patchAttributes(fields(bytes)), body: bytes }
    : patchConfiguration(bytes, path === '/remote-config-resolver/v3/configuration');
  const { changed } = result;
  console.log('spotify-proto-config ' + path + ' changed=' + changed);
  return changed ? { body: result.body } : {};
}

let result = {};
try {
  result = handleResponse();
} catch (error) {
  console.log('spotify-proto-config pass-through: ' + error.message);
}
$done(result);
