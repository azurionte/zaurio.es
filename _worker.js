import { handleBearAPI } from './workers/bear-room.js';
export { BearRoom } from './workers/bear-room.js';
import dinoCompraAssets from './workers/dinofit-compra-assets.mjs';

const DEFAULT_SUPABASE_URL = "https://adpjitccwwvlydrtvvqk.supabase.co";
const VELOCICHEF_PUSH_KEY_PATH = "/api/velocichef/push-public-key";
const VELOCICHEF_PUSH_SEND_PATH = "/api/velocichef/push/send-due";
const VELOCICHEF_STEP_IMAGE_PATH = "/api/velocichef/step-image";
const PAYSLIP_UPDATES_PATH = "/payslip-updates/";
const PAYSLIP_UPDATES_BUCKET = "payslip-updates";
const PAYSLIP_UPDATES_GITHUB_RAW = "https://raw.githubusercontent.com/azurionte/zaurio.es/main/payslip-updates/";
const VELOCICHEF_DEFAULT_IMAGE_MODEL = "@cf/black-forest-labs/flux-1-schnell";
const VELOCICHEF_MAX_IMAGE_PROMPT_LENGTH = 1600;
const VELOCICHEF_MAX_SCENE_GOAL_LENGTH = 260;
const VELOCICHEF_MAX_SEARCH_QUERY_LENGTH = 120;
const VELOCICHEF_FORBIDDEN_IMAGE_TERMS = [
  "hand", "hands", "finger", "fingers", "arm", "arms", "body", "bodies", "person", "people",
  "human", "humans", "face", "faces", "chef", "cook", "woman", "women", "man", "men",
  "child", "children", "portrait", "selfie", "text", "words", "letters", "caption", "captions",
  "label", "labels", "typography", "watermark", "signature", "title", "titles", "number",
  "numbers", "step", "steps", "banner", "banners", "badge", "badges", "ribbon", "ribbons",
  "overlay", "overlays", "sticker", "stickers", "poster", "posters", "card", "cards",
];

function rewriteEmprezaurioHtml(html) {
  const version = Date.now().toString();
  return html
    .replace(/(\.\/app\/app\.css)\?v=[^"' >]+/g, `$1?v=${version}`)
    .replace(/(\.\/app\/app\.js)\?v=[^"' >]+/g, `$1?v=${version}`)
    .replace(/(\.\/app\/app\.css)(?!\?)/g, `$1?v=${version}`)
    .replace(/(\.\/app\/app\.js)(?!\?)/g, `$1?v=${version}`);
}

function jsonResponse(body, init = {}) {
  const headers = new Headers(init.headers || {});
  headers.set("Content-Type", "application/json; charset=utf-8");
  if (!headers.has("Cache-Control")) {
    headers.set("Cache-Control", "no-store");
  }
  return new Response(JSON.stringify(body), {
    ...init,
    headers,
  });
}

function encodeUtf8(value) {
  return new TextEncoder().encode(value);
}

function concatBytes(...parts) {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const result = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

function base64UrlToUint8Array(value) {
  const normalized = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4 || 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function uint8ArrayToBase64Url(bytes) {
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function uint8ArrayToBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    const chunk = bytes.slice(index, index + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function uint32ToBytes(value) {
  return new Uint8Array([
    (value >>> 24) & 255,
    (value >>> 16) & 255,
    (value >>> 8) & 255,
    value & 255,
  ]);
}

function parseDerEcdsaSignature(signatureBytes) {
  if (signatureBytes.length === 64) return signatureBytes;
  if (signatureBytes[0] !== 0x30) {
    throw new Error("Firma ECDSA en formato no soportado.");
  }
  let offset = 2;
  if (signatureBytes[offset] !== 0x02) throw new Error("Firma ECDSA invalida.");
  offset += 1;
  const rLength = signatureBytes[offset];
  offset += 1;
  const r = signatureBytes.slice(offset, offset + rLength);
  offset += rLength;
  if (signatureBytes[offset] !== 0x02) throw new Error("Firma ECDSA invalida.");
  offset += 1;
  const sLength = signatureBytes[offset];
  offset += 1;
  const s = signatureBytes.slice(offset, offset + sLength);

  const rNormalized = r[0] === 0 ? r.slice(1) : r;
  const sNormalized = s[0] === 0 ? s.slice(1) : s;
  const result = new Uint8Array(64);
  result.set(rNormalized.slice(-32), 32 - Math.min(32, rNormalized.length));
  result.set(sNormalized.slice(-32), 64 - Math.min(32, sNormalized.length));
  return result;
}

async function hmacSha256(keyBytes, dataBytes) {
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, dataBytes));
}

async function hkdfExtract(salt, ikm) {
  return hmacSha256(salt, ikm);
}

async function hkdfExpand(prk, info, length) {
  let previous = new Uint8Array(0);
  let output = new Uint8Array(0);
  let counter = 1;

  while (output.length < length) {
    previous = await hmacSha256(prk, concatBytes(previous, info, new Uint8Array([counter])));
    output = concatBytes(output, previous);
    counter += 1;
  }

  return output.slice(0, length);
}

async function createVapidJwt(env, audience) {
  const publicKeyRaw = base64UrlToUint8Array(env.VAPID_PUBLIC_KEY || "");
  const privateKeyRaw = String(env.VAPID_PRIVATE_KEY || "");
  if (publicKeyRaw.length !== 65 || !privateKeyRaw) {
    throw new Error("Faltan VAPID_PUBLIC_KEY o VAPID_PRIVATE_KEY.");
  }

  const x = uint8ArrayToBase64Url(publicKeyRaw.slice(1, 33));
  const y = uint8ArrayToBase64Url(publicKeyRaw.slice(33, 65));

  const privateKey = await crypto.subtle.importKey(
    "jwk",
    {
      kty: "EC",
      crv: "P-256",
      x,
      y,
      d: privateKeyRaw,
      ext: true,
      key_ops: ["sign"],
    },
    {
      name: "ECDSA",
      namedCurve: "P-256",
    },
    false,
    ["sign"],
  );

  const header = uint8ArrayToBase64Url(encodeUtf8(JSON.stringify({
    typ: "JWT",
    alg: "ES256",
  })));
  const payload = uint8ArrayToBase64Url(encodeUtf8(JSON.stringify({
    aud: audience,
    exp: Math.floor(Date.now() / 1000) + (60 * 60 * 12),
    sub: env.VAPID_SUBJECT || "mailto:hola@zaurio.es",
  })));
  const unsigned = `${header}.${payload}`;
  const signatureBuffer = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    privateKey,
    encodeUtf8(unsigned),
  );
  const signature = parseDerEcdsaSignature(new Uint8Array(signatureBuffer));
  return `${unsigned}.${uint8ArrayToBase64Url(signature)}`;
}

async function encryptPushPayload(subscription, payloadText) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const userPublicKeyBytes = base64UrlToUint8Array(subscription.p256dh);
  const authSecretBytes = base64UrlToUint8Array(subscription.auth);
  const userPublicKey = await crypto.subtle.importKey(
    "raw",
    userPublicKeyBytes,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const serverKeys = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  );
  const sharedSecret = new Uint8Array(await crypto.subtle.deriveBits(
    { name: "ECDH", public: userPublicKey },
    serverKeys.privateKey,
    256,
  ));
  const serverPublicKeyBytes = new Uint8Array(await crypto.subtle.exportKey("raw", serverKeys.publicKey));
  const keyInfo = concatBytes(
    encodeUtf8("WebPush: info"),
    new Uint8Array([0]),
    userPublicKeyBytes,
    serverPublicKeyBytes,
  );
  const keyPrk = await hkdfExtract(authSecretBytes, sharedSecret);
  const ikm = await hkdfExpand(keyPrk, keyInfo, 32);
  const contentPrk = await hkdfExtract(salt, ikm);
  const cek = await hkdfExpand(contentPrk, concatBytes(encodeUtf8("Content-Encoding: aes128gcm"), new Uint8Array([0])), 16);
  const nonce = await hkdfExpand(contentPrk, concatBytes(encodeUtf8("Content-Encoding: nonce"), new Uint8Array([0])), 12);
  const plainText = concatBytes(encodeUtf8(payloadText), new Uint8Array([0x02]));
  const aesKey = await crypto.subtle.importKey(
    "raw",
    cek,
    { name: "AES-GCM" },
    false,
    ["encrypt"],
  );
  const cipherText = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce },
    aesKey,
    plainText,
  ));
  const recordSize = 4096;
  const header = concatBytes(
    salt,
    uint32ToBytes(recordSize),
    new Uint8Array([serverPublicKeyBytes.length]),
    serverPublicKeyBytes,
  );
  return concatBytes(header, cipherText);
}

async function sendWebPush(env, subscription, payload) {
  const endpoint = String(subscription.endpoint || "");
  const audience = new URL(endpoint).origin;
  const token = await createVapidJwt(env, audience);
  const body = await encryptPushPayload(subscription, JSON.stringify(payload));

  return fetch(endpoint, {
    method: "POST",
    headers: {
      TTL: "2419200",
      Urgency: payload.urgency || (payload.kind === "thaw" ? "high" : "normal"),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      Authorization: `vapid t=${token}, k=${env.VAPID_PUBLIC_KEY}`,
    },
    body,
  });
}

async function supabaseAdminFetch(env, path, init = {}) {
  const supabaseUrl = env.SUPABASE_URL || DEFAULT_SUPABASE_URL;
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceRoleKey) {
    throw new Error("Falta SUPABASE_SERVICE_ROLE_KEY en el worker.");
  }

  const headers = new Headers(init.headers || {});
  headers.set("apikey", serviceRoleKey);
  headers.set("Authorization", `Bearer ${serviceRoleKey}`);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  return fetch(`${supabaseUrl}/rest/v1${path}`, {
    ...init,
    headers,
  });
}

async function readSupabaseJson(env, path) {
  const response = await supabaseAdminFetch(env, path, { method: "GET" });
  if (!response.ok) {
    throw new Error(`Supabase devolvio ${response.status} al leer ${path}.`);
  }
  return response.json();
}

function getPayslipUpdateContentType(fileName) {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".yml") || lower.endsWith(".yaml")) return "text/yaml; charset=utf-8";
  if (lower.endsWith(".json")) return "application/json; charset=utf-8";
  if (lower.endsWith(".exe")) return "application/vnd.microsoft.portable-executable";
  if (lower.endsWith(".dmg")) return "application/x-apple-diskimage";
  if (lower.endsWith(".zip")) return "application/zip";
  if (lower.endsWith(".blockmap")) return "application/octet-stream";
  return "application/octet-stream";
}

function payslipStorageObjectUrl(supabaseUrl, objectName) {
  return `${supabaseUrl}/storage/v1/object/${PAYSLIP_UPDATES_BUCKET}/${encodeURIComponent(objectName)}`;
}

function parseSingleByteRange(rangeHeader, totalSize) {
  const match = String(rangeHeader || "").match(/^bytes=(\d*)-(\d*)$/);
  if (!match || !Number.isFinite(totalSize) || totalSize <= 0) return null;
  let start;
  let end;
  if (match[1] === "" && match[2] === "") return null;
  if (match[1] === "") {
    const suffixLength = Number(match[2]);
    if (!Number.isFinite(suffixLength) || suffixLength <= 0) return null;
    start = Math.max(0, totalSize - suffixLength);
    end = totalSize - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === "" ? totalSize - 1 : Number(match[2]);
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= totalSize) return null;
  return {
    start,
    end: Math.min(end, totalSize - 1),
  };
}

// Workers Static Assets does not serve byte ranges itself. Native iOS
// media elements require an exact 206 body and Content-Range for streaming.
// This helper is used solely for Bear's local MP3 route, never other assets.
function bearMusicRangeBody(body, start, end) {
  const reader = body.getReader();
  let offset = 0;
  const slice = new ReadableStream({
    async pull(controller) {
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) {
            controller.error(new Error("Truncated Bear music asset"));
            return;
          }
          const from = Math.max(0, start - offset);
          const to = Math.min(value.byteLength, end + 1 - offset);
          offset += value.byteLength;
          if (to > from) controller.enqueue(value.subarray(from, to));
          if (offset > end) {
            controller.close();
            // Stop consuming the full upstream file when the requested bytes
            // have been served, especially Safari's initial two-byte probe.
            void reader.cancel().catch(() => {});
            return;
          }
          if (to > from) return;
        }
      } catch (error) {
        controller.error(error);
      }
    },
    cancel(reason) { return reader.cancel(reason); },
  });
  // Workers derives Content-Length from the body, not the header alone.
  // FixedLengthStream guarantees correct wire length without buffering MP3s.
  if (typeof FixedLengthStream === "function") {
    const fixed = new FixedLengthStream(end - start + 1);
    void slice.pipeTo(fixed.writable).catch(() => {});
    return fixed.readable;
  }
  return slice;
}

async function fetchBearMusicAsset(request, env, assetUrl) {
  const requestHeaders = new Headers(request.headers);
  const rangeHeader = request.method === "GET" ? requestHeaders.get("Range") : null;
  const ifRange = requestHeaders.get("If-Range");
  requestHeaders.delete("Range");
  requestHeaders.delete("If-Range");
  requestHeaders.set("Accept-Encoding", "identity");
  const asset = await env.ASSETS.fetch(new Request(assetUrl, { method: request.method, headers: requestHeaders }));
  // Preserve actual errors, redirects and conditional 304 from the binding.
  if (asset.status !== 200) return asset;
  const headers = new Headers(asset.headers);
  headers.set("Content-Type", "audio/mpeg");
  headers.set("Accept-Ranges", "bytes");
  headers.delete("Content-Range");
  // HEAD and a mismatched If-Range validator describe the full representation.
  const etag = headers.get("ETag");
  const lastModified = headers.get("Last-Modified");
  const validatorMatches = !ifRange || (etag && !etag.startsWith("W/") && ifRange === etag) || (lastModified && ifRange === lastModified);
  if (!rangeHeader || !validatorMatches) {
    return new Response(request.method === "HEAD" ? null : asset.body, { status: 200, headers });
  }
  const declared = headers.get("Content-Length");
  let total = declared && /^\d+$/.test(declared) ? Number(declared) : NaN;
  let bytes = null;
  if (!Number.isSafeInteger(total) || total < 0 || (headers.has("Content-Encoding") && headers.get("Content-Encoding") !== "identity")) {
    // Static assets have a platform size limit; current MP3s are under 5 MB.
    // If metadata is absent, measure the actual unencoded representation.
    bytes = new Uint8Array(await asset.arrayBuffer());
    total = bytes.byteLength;
    headers.delete("Content-Encoding");
  }
  const range = parseSingleByteRange(rangeHeader.trim(), total);
  if (!range) {
    if (!bytes) void asset.body?.cancel().catch(() => {});
    headers.set("Content-Range", `bytes */${total}`);
    headers.set("Content-Length", "0");
    return new Response(null, { status: 416, headers });
  }
  headers.set("Content-Range", `bytes ${range.start}-${range.end}/${total}`);
  headers.set("Content-Length", String(range.end - range.start + 1));
  const body = bytes ? bytes.subarray(range.start, range.end + 1) : bearMusicRangeBody(asset.body, range.start, range.end);
  return new Response(body, { status: 206, headers });
}

function createCompositePayslipHeaders(objectName, manifest, range = null) {
  const headers = new Headers();
  headers.set("Content-Type", manifest.contentType || getPayslipUpdateContentType(objectName));
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Accept-Ranges", "bytes");
  if (range) headers.set("Content-Range", `bytes ${range.start}-${range.end}/${manifest.totalSize}`);
  return headers;
}

async function fetchPayslipManifest(supabaseUrl, serviceRoleKey, objectName) {
  const response = await fetch(payslipStorageObjectUrl(supabaseUrl, `${objectName}.parts.json`), {
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
    },
  });
  if (!response.ok) return null;
  let manifest;
  try {
    const text = await response.text();
    manifest = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch (error) {
    console.error("No pude leer el manifiesto troceado de Payslip.", error);
    return null;
  }
  if (!manifest || !Array.isArray(manifest.parts) || !Number.isFinite(manifest.totalSize)) return null;
  let offset = 0;
  manifest.parts = manifest.parts.map((part) => {
    const size = Number(part.size || 0);
    const normalized = {
      name: String(part.name || ""),
      size,
      start: offset,
      end: offset + size - 1,
    };
    offset += size;
    return normalized;
  });
  if (offset !== manifest.totalSize || manifest.parts.some((part) => !part.name || part.size <= 0)) return null;
  return manifest;
}

async function fetchPayslipPartStream(supabaseUrl, serviceRoleKey, partName, start, end) {
  const response = await fetch(payslipStorageObjectUrl(supabaseUrl, partName), {
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      Range: `bytes=${start}-${end}`,
    },
  });
  if (!response.ok && response.status !== 206) {
    throw new Error(`No pude leer la parte ${partName}.`);
  }
  return response.body;
}

function streamCompositePayslipObject(supabaseUrl, serviceRoleKey, manifest, range) {
  const selected = manifest.parts
    .filter((part) => part.end >= range.start && part.start <= range.end)
    .map((part) => ({
      part,
      start: Math.max(0, range.start - part.start),
      end: Math.min(part.size - 1, range.end - part.start),
    }));

  return new ReadableStream({
    async start(controller) {
      try {
        for (const item of selected) {
          const body = await fetchPayslipPartStream(
            supabaseUrl,
            serviceRoleKey,
            item.part.name,
            item.start,
            item.end,
          );
          const reader = body.getReader();
          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              controller.enqueue(value);
            }
          } finally {
            reader.releaseLock();
          }
        }
        controller.close();
      } catch (error) {
        controller.error(error);
      }
    },
  });
}

async function fetchCompositePayslipUpdateAsset(request, env, objectName, supabaseUrl, serviceRoleKey) {
  const manifest = await fetchPayslipManifest(supabaseUrl, serviceRoleKey, objectName);
  if (!manifest) return null;

  const requestedRange = request.headers.get("Range");
  const range = requestedRange
    ? parseSingleByteRange(requestedRange, manifest.totalSize)
    : { start: 0, end: manifest.totalSize - 1 };

  if (!range) {
    return new Response(null, {
      status: 416,
      headers: {
        "Content-Range": `bytes */${manifest.totalSize}`,
        "Accept-Ranges": "bytes",
        "Access-Control-Allow-Origin": "*",
      },
    });
  }

  const headers = createCompositePayslipHeaders(objectName, manifest, requestedRange ? range : null);
  if (request.method === "HEAD") {
    return new Response(null, {
      status: requestedRange ? 206 : 200,
      headers,
    });
  }

  return new Response(streamCompositePayslipObject(supabaseUrl, serviceRoleKey, manifest, range), {
    status: requestedRange ? 206 : 200,
    headers,
  });
}

async function fetchPayslipUpdateAsset(request, env, path) {
  const objectName = decodeURIComponent(path.slice(PAYSLIP_UPDATES_PATH.length)).replace(/^\/+/, "");
  if (!objectName || objectName.includes("..")) {
    return new Response("No encontrado", { status: 404 });
  }

  if (
    objectName.startsWith("apps/") ||
    objectName === "latest.yml" ||
    objectName === "DemoBuildingToolsInstaller.exe" ||
    objectName === "DBT.exe" ||
    /^DemoBuildingToolsWebSetup-\d+\.\d+\.\d+\.exe$/i.test(objectName) ||
    objectName.endsWith(".blockmap") ||
    objectName.endsWith(".nsis.7z") ||
    /^(PayslipCreatorSetup|DemoBuildingToolsSetup)-\d+\.\d+\.\d+\.exe$/i.test(objectName)
  ) {
    if (objectName.endsWith(".json")) {
      const apiUrl = `https://api.github.com/repos/azurionte/zaurio.es/contents/payslip-updates/${objectName.split("/").map(encodeURIComponent).join("/")}?ref=main&ts=${Date.now()}`;
      const apiResponse = await fetch(apiUrl, {
        headers: {
          "Accept": "application/vnd.github+json",
          "User-Agent": "zaurio-dbt-updater",
        },
      });
      if (!apiResponse.ok) {
        return new Response("No encontrado", { status: apiResponse.status === 404 ? 404 : apiResponse.status });
      }
      const payload = await apiResponse.json();
      const content = atob(String(payload.content || "").replace(/\s+/g, ""));
      const headers = new Headers();
      headers.set("Content-Type", getPayslipUpdateContentType(objectName));
      headers.set("Cache-Control", "no-store");
      headers.set("Access-Control-Allow-Origin", "*");
      return new Response(content, { status: 200, headers });
    }
    let rawUrl = `${PAYSLIP_UPDATES_GITHUB_RAW}${objectName.split("/").map(encodeURIComponent).join("/")}`;
    const upstreamHeaders = {};
    const range = request.headers.get("Range");
    if (range) upstreamHeaders.Range = range;
    const upstream = await fetch(rawUrl, {
      method: request.method === "HEAD" ? "HEAD" : "GET",
      headers: upstreamHeaders,
    });
    if (!upstream.ok) {
      return new Response("No encontrado", { status: upstream.status === 404 ? 404 : upstream.status });
    }
    const headers = new Headers(upstream.headers);
    headers.set("Content-Type", upstream.headers.get("Content-Type") || getPayslipUpdateContentType(objectName));
    headers.set("Cache-Control", objectName === "latest.yml" || objectName === "DemoBuildingToolsInstaller.exe" || objectName === "DBT.exe" || objectName.endsWith(".json") ? "no-store" : "public, max-age=31536000, immutable");
    headers.set("Access-Control-Allow-Origin", "*");
    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers,
    });
  }

  const supabaseUrl = env.SUPABASE_URL || DEFAULT_SUPABASE_URL;
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceRoleKey) {
    return new Response("Actualizaciones no configuradas", { status: 503 });
  }

  const storageUrl = payslipStorageObjectUrl(supabaseUrl, objectName);
  const requestHeaders = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
  };
  const range = request.headers.get("Range");
  if (range) requestHeaders.Range = range;

  const response = await fetch(storageUrl, {
    method: request.method === "HEAD" ? "HEAD" : "GET",
    headers: requestHeaders,
  });

  if (!response.ok) {
    try {
      const composite = await fetchCompositePayslipUpdateAsset(request, env, objectName, supabaseUrl, serviceRoleKey);
      if (composite) return composite;
    } catch (error) {
      console.error("No pude servir la actualizacion troceada de Payslip.", error);
    }
    return new Response("No encontrado", { status: response.status === 404 ? 404 : response.status });
  }

  const headers = new Headers(response.headers);
  headers.set("Content-Type", response.headers.get("Content-Type") || getPayslipUpdateContentType(objectName));
  headers.set("Cache-Control", objectName === "latest.yml" ? "no-store" : "public, max-age=31536000, immutable");
  headers.set("Access-Control-Allow-Origin", "*");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function fetchDueReminders(env, limit = 50) {
  const nowIso = encodeURIComponent(new Date().toISOString());
  return readSupabaseJson(
    env,
    `/velocichef_reminders?select=id,user_id,week_id,reminder_kind,trigger_at,payload&delivered_at=is.null&trigger_at=lte.${nowIso}&order=trigger_at.asc&limit=${limit}`,
  );
}

async function fetchSubscriptionsForUser(env, userId) {
  return readSupabaseJson(
    env,
    `/velocichef_push_subscriptions?select=endpoint,p256dh,auth,user_agent,created_at,updated_at&enabled=is.true&user_id=eq.${encodeURIComponent(userId)}`,
  );
}

async function fetchRecentWeeksForUser(env, userId, limit = 8) {
  if (!userId) return [];
  return readSupabaseJson(
    env,
    `/velocichef_weeks?select=id,user_id,start_date,end_date,created_at,updated_at&user_id=eq.${encodeURIComponent(userId)}&order=start_date.desc&order=updated_at.desc&limit=${limit}`,
  );
}

async function markReminderDelivered(env, reminderId) {
  const response = await supabaseAdminFetch(
    env,
    `/velocichef_reminders?id=eq.${encodeURIComponent(reminderId)}`,
    {
      method: "PATCH",
      headers: {
        Prefer: "return=minimal",
      },
      body: JSON.stringify({
        delivered_at: new Date().toISOString(),
      }),
    },
  );
  if (!response.ok) {
    throw new Error(`No pude marcar el recordatorio ${reminderId} como entregado.`);
  }
}

async function disableSubscription(env, endpoint) {
  await supabaseAdminFetch(
    env,
    `/velocichef_push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}`,
    {
      method: "PATCH",
      headers: {
        Prefer: "return=minimal",
      },
      body: JSON.stringify({
        enabled: false,
        updated_at: new Date().toISOString(),
      }),
    },
  );
}

function extractPushDeviceId(userAgent) {
  const match = String(userAgent || "").match(/\[vc-device:([^\]]+)\]\s*$/i);
  return match?.[1] ? String(match[1]).trim() : "";
}

function normalizeSubscriptionUserAgent(userAgent) {
  return String(userAgent || "").replace(/\s*\[vc-device:[^\]]+\]\s*$/i, "").trim();
}

function dedupeSubscriptions(subscriptions) {
  const deduped = new Map();
  for (const subscription of subscriptions || []) {
    const taggedDeviceId = extractPushDeviceId(subscription.user_agent);
    const signature = taggedDeviceId
      ? `device:${taggedDeviceId}`
      : (normalizeSubscriptionUserAgent(subscription.user_agent)
        ? `ua:${normalizeSubscriptionUserAgent(subscription.user_agent)}`
        : `endpoint:${subscription.endpoint}`);
    const currentTimestamp = new Date(subscription.updated_at || subscription.created_at || 0).getTime();
    const existing = deduped.get(signature);
    const existingTimestamp = existing ? new Date(existing.updated_at || existing.created_at || 0).getTime() : -Infinity;
    if (!existing || currentTimestamp >= existingTimestamp) {
      deduped.set(signature, subscription);
    }
  }
  return Array.from(deduped.values());
}

function compareWeeksByPriority(left, right) {
  const endDiff = String(right?.end_date || "").localeCompare(String(left?.end_date || ""));
  if (endDiff) return endDiff;
  const startDiff = String(right?.start_date || "").localeCompare(String(left?.start_date || ""));
  if (startDiff) return startDiff;
  const updatedDiff = new Date(right?.updated_at || 0).getTime() - new Date(left?.updated_at || 0).getTime();
  if (updatedDiff) return updatedDiff;
  return new Date(right?.created_at || 0).getTime() - new Date(left?.created_at || 0).getTime();
}

function buildPrimaryWeekMap(weeks) {
  const grouped = new Map();
  for (const week of weeks || []) {
    const userId = String(week?.user_id || "").trim();
    const weekId = String(week?.id || "").trim();
    if (!userId || !weekId) continue;
    const current = grouped.get(userId);
    if (!current || compareWeeksByPriority(week, current) < 0) {
      grouped.set(userId, week);
    }
  }
  return new Map(Array.from(grouped.entries()).map(([userId, week]) => [userId, week.id]));
}

async function processDueVelocichefNotifications(env, limit = 50) {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
    return {
      ok: false,
      error: "Faltan claves VAPID en el worker.",
    };
  }

  const reminders = await fetchDueReminders(env, limit);
  const stats = {
    ok: true,
    scanned: Array.isArray(reminders) ? reminders.length : 0,
    delivered: 0,
    skipped: 0,
    suppressed: 0,
    invalidSubscriptions: 0,
    errors: [],
  };

  let primaryWeekByUser = new Map();
  const reminderUsers = Array.from(new Set((reminders || []).map((reminder) => reminder.user_id).filter(Boolean)));
  if (reminderUsers.length) {
    try {
      const allWeeks = [];
      for (const userId of reminderUsers) {
        // Secuencial para mantener controlado el trafico al backend.
        // eslint-disable-next-line no-await-in-loop
        const weeks = await fetchRecentWeeksForUser(env, userId);
        allWeeks.push(...(Array.isArray(weeks) ? weeks : []));
      }
      primaryWeekByUser = buildPrimaryWeekMap(allWeeks);
    } catch (error) {
      stats.errors.push(error instanceof Error ? error.message : "No pude leer las semanas activas de los recordatorios.");
    }
  }

  for (const reminder of reminders || []) {
    const primaryWeekId = reminder.week_id ? primaryWeekByUser.get(reminder.user_id) : "";
    if (
      reminder.week_id
      && reminder.reminder_kind !== "timer"
      && primaryWeekId
      && reminder.week_id !== primaryWeekId
    ) {
      try {
        await markReminderDelivered(env, reminder.id);
        stats.suppressed += 1;
      } catch (error) {
        stats.errors.push(error instanceof Error ? error.message : "No pude suprimir un recordatorio duplicado.");
      }
      continue;
    }

    const deliveredAt = new Date().toISOString();
    const payload = {
      title: reminder.payload?.title || "VelociChef",
      body: reminder.payload?.body || "Tienes un recordatorio pendiente.",
      url: reminder.payload?.url || "https://herramientas.zaurio.es/velocichef/",
      icon: reminder.payload?.icon || "/velocichef/assets/store_icon.png",
      badge: reminder.payload?.badge || "/velocichef/assets/store_icon.png",
      tag: reminder.payload?.tag || reminder.id,
      kind: reminder.payload?.kind || "meal",
      actions: Array.isArray(reminder.payload?.actions) ? reminder.payload.actions : [],
      actionLabel: reminder.payload?.actionLabel || "",
      actionType: reminder.payload?.actionType || "",
      timestamp: reminder.payload?.timestamp || reminder.payload?.triggerAt || deliveredAt,
      renotify: !!reminder.payload?.renotify,
      requireInteraction: !!reminder.payload?.requireInteraction,
      vibrate: Array.isArray(reminder.payload?.vibrate) ? reminder.payload.vibrate : [],
      badgeCount: Math.max(1, Number(reminder.payload?.badgeCount || 1)),
      urgency: reminder.payload?.urgency || (reminder.payload?.kind === "thaw" ? "high" : "normal"),
      reminderId: reminder.payload?.reminderId || reminder.id,
      groupKey: reminder.payload?.groupKey || "",
      mealId: reminder.payload?.mealId || null,
      stepId: reminder.payload?.stepId || null,
      mealDate: reminder.payload?.mealDate || null,
      mealKey: reminder.payload?.mealKey || null,
      mealTitle: reminder.payload?.mealTitle || null,
      timerId: reminder.payload?.timerId || null,
      timerLabel: reminder.payload?.timerLabel || null,
      ingredient: reminder.payload?.ingredient || null,
      deliveredAt,
    };

    let subscriptions = [];
    try {
      subscriptions = dedupeSubscriptions(await fetchSubscriptionsForUser(env, reminder.user_id));
    } catch (error) {
      stats.errors.push(error instanceof Error ? error.message : "No pude leer suscripciones.");
      continue;
    }

    if (!subscriptions.length) {
      stats.skipped += 1;
      continue;
    }

    let sentToAnyDevice = false;

    for (const subscription of subscriptions) {
      try {
        const response = await sendWebPush(env, subscription, payload);
        if (response.ok || response.status === 201) {
          sentToAnyDevice = true;
          continue;
        }

        if (response.status === 404 || response.status === 410) {
          stats.invalidSubscriptions += 1;
          await disableSubscription(env, subscription.endpoint);
          continue;
        }

        const message = await response.text().catch(() => "");
        stats.errors.push(`Push ${response.status} para ${subscription.endpoint}: ${message}`);
      } catch (error) {
        stats.errors.push(error instanceof Error ? error.message : "Fallo enviando web push.");
      }
    }

    if (sentToAnyDevice) {
      try {
        await markReminderDelivered(env, reminder.id);
        stats.delivered += 1;
      } catch (error) {
        stats.errors.push(error instanceof Error ? error.message : "No pude cerrar el recordatorio.");
      }
    } else {
      stats.skipped += 1;
    }
  }

  return stats;
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", encodeUtf8(String(value || "")));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function sanitizeVelocichefSearchQuery(value) {
  const stopWords = new Set([
    "de", "la", "el", "los", "las", "del", "con", "sin", "para", "por", "una", "un",
    "unos", "unas", "que", "este", "esta", "estos", "estas", "realistic", "realistico",
    "kitchen", "home", "scene", "clean", "close", "closeup", "overhead", "mobile",
    "friendly", "showing", "show", "step", "current", "dish", "meal", "style", "text",
    "labels", "captions", "watermarks", "focus", "only", "action", "ingredients", "needed",
    "this", "recipe", "no", "and", "the", "a", "an",
  ]);

  return String(value || "")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/[^0-9A-Za-zÀ-ÿ\s-]/g, " ")
    .split(/\s+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 1)
    .filter((part) => !stopWords.has(part.toLowerCase()))
    .slice(0, 10)
    .join(" ");
}

function stripForbiddenImageTerms(value) {
  let sanitized = String(value || "");
  VELOCICHEF_FORBIDDEN_IMAGE_TERMS.forEach((term) => {
    const pattern = new RegExp(`\\b${term}\\b`, "gi");
    sanitized = sanitized.replace(pattern, " ");
  });
  return sanitized.replace(/\s+/g, " ").trim();
}

function buildSafeSceneGoal(step) {
  const explicitQuery = String(step?.image_search_query || step?.imageSearchQuery || "").trim();
  const raw = explicitQuery || String(step?.image_prompt || step?.imagePrompt || step?.text || "").trim();
  const withoutStepBadges = raw.replace(/\bstep\s*[-:]?\s*\d+\b/gi, " ");
  const withoutMentions = stripForbiddenImageTerms(withoutStepBadges);
  const cleaned = withoutMentions
    .replace(/\b(food|ingredients|overhead|top[\s-]?down|no people|no person|illustration|digital|semi[\s-]?flat|cookbook)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return shortenVelocichefText(cleaned || "food ingredients and cookware arranged for this recipe step", VELOCICHEF_MAX_SCENE_GOAL_LENGTH);
}

function looksUnsafePublicImage(photo) {
  const description = [
    photo?.alt || "",
    photo?.photographer || "",
    photo?.url || "",
  ].join(" ").toLowerCase();
  return VELOCICHEF_FORBIDDEN_IMAGE_TERMS.some((term) => description.includes(term));
}

function shortenVelocichefText(value, maxLength) {
  const normalized = String(value || "").replace(/\s+/g, " ").trim();
  if (!normalized || normalized.length <= maxLength) return normalized;
  const shortened = normalized.slice(0, Math.max(0, maxLength - 1));
  const boundary = Math.max(
    shortened.lastIndexOf(". "),
    shortened.lastIndexOf(", "),
    shortened.lastIndexOf(" "),
  );
  const compact = (boundary > Math.floor(maxLength * 0.55) ? shortened.slice(0, boundary) : shortened).trim();
  return `${compact}.`;
}

function shortenVelocichefQuery(value, maxLength) {
  const normalized = String(value || "").replace(/\s+/g, " ").trim();
  if (!normalized || normalized.length <= maxLength) return normalized;
  const shortened = normalized.slice(0, maxLength);
  const boundary = shortened.lastIndexOf(" ");
  return (boundary > Math.floor(maxLength * 0.55) ? shortened.slice(0, boundary) : shortened).trim();
}

function buildVelocichefStepImagePrompt(body) {
  const meal = body?.meal || {};
  const step = body?.step || {};
  const sceneGoal = buildSafeSceneGoal(step);

  const prompt = [
    "Top-down cookbook illustration of a cooking step.",
    meal.title ? `Recipe: ${shortenVelocichefText(meal.title, 90)}` : "",
    step.title ? `Step: ${shortenVelocichefText(stripForbiddenImageTerms(step.title), 90)}` : "",
    sceneGoal ? `Scene: ${sceneGoal}` : "",
    "Show only the exact current-step state, never a future step and never the finished plated dish.",
    "Use only the ingredients and cookware that belong to this step.",
    "If this step prepares an empty bowl, tray, pan or pot for later, keep it empty or only with what this step has already added.",
    "If this step is cutting or peeling, show the whole ingredient, some cut pieces and a resting knife, never a hand.",
    "Warm light, natural vibrant colors, gentle shading, rounded clean shapes, vector-like semi-flat style, soft wooden background.",
    "No people, no hands, no fingers, no arms, no faces, no body parts.",
    "No text, no labels, no numbers, no captions, no watermark, no UI, no badges or banners.",
  ].filter(Boolean).join(" ");

  return shortenVelocichefText(prompt, VELOCICHEF_MAX_IMAGE_PROMPT_LENGTH);
}

function buildVelocichefStepSearchQuery(body) {
  const meal = body?.meal || {};
  const step = body?.step || {};
  const explicit = stripForbiddenImageTerms(String(step.image_search_query || step.imageSearchQuery || body?.searchQuery || "").trim());
  if (explicit) {
    return shortenVelocichefQuery(
      `${sanitizeVelocichefSearchQuery(explicit)} food overhead no people`.trim(),
      VELOCICHEF_MAX_SEARCH_QUERY_LENGTH,
    );
  }

  const combined = [
    step.title || "",
    step.text || "",
    buildSafeSceneGoal(step),
  ].filter(Boolean).join(" ");

  const sanitized = sanitizeVelocichefSearchQuery(combined);
  return shortenVelocichefQuery(
    `${sanitized || sanitizeVelocichefSearchQuery(meal.title || "home cooking step")} food overhead no people`.trim(),
    VELOCICHEF_MAX_SEARCH_QUERY_LENGTH,
  );
}

function getVelocichefImageCacheKey(prompt, searchQuery) {
  return `${prompt}__${searchQuery}`;
}

async function readVelocichefCachedImage(prompt, searchQuery) {
  const cacheKey = await sha256Hex(getVelocichefImageCacheKey(prompt, searchQuery));
  return caches.default.match(new Request(`https://zaurio.es${VELOCICHEF_STEP_IMAGE_PATH}?cache=${cacheKey}`));
}

async function writeVelocichefCachedImage(prompt, searchQuery, response) {
  const cacheKey = await sha256Hex(getVelocichefImageCacheKey(prompt, searchQuery));
  await caches.default.put(
    new Request(`https://zaurio.es${VELOCICHEF_STEP_IMAGE_PATH}?cache=${cacheKey}`),
    response,
  );
}

async function normalizeWorkersAiImagePayload(aiResult) {
  if (!aiResult) return null;

  if (typeof aiResult === "object" && typeof aiResult.image === "string") {
    return {
      data: aiResult.image,
      mimeType: aiResult.mimeType || "image/png",
    };
  }

  const response = aiResult instanceof Response ? aiResult : new Response(aiResult);
  const buffer = await response.arrayBuffer();
  if (!buffer.byteLength) return null;

  return {
    data: uint8ArrayToBase64(new Uint8Array(buffer)),
    mimeType: response.headers.get("content-type") || "image/png",
  };
}

async function generateWorkersAiStepImage(env, prompt) {
  if (!env.AI || typeof env.AI.run !== "function") {
    return {
      image: null,
      configured: false,
      error: "Workers AI no esta configurado en este worker.",
    };
  }

  try {
    const aiResult = await env.AI.run(
      env.VELOCICHEF_IMAGE_MODEL || VELOCICHEF_DEFAULT_IMAGE_MODEL,
      { prompt },
    );
    const image = await normalizeWorkersAiImagePayload(aiResult);
    if (!image?.data) {
      return {
        image: null,
        configured: true,
        error: "Workers AI no devolvio una imagen util.",
      };
    }
    return {
      image: {
        src: `data:${image.mimeType || "image/png"};base64,${image.data}`,
        mimeType: image.mimeType || "image/png",
        provider: "workers-ai",
      },
      configured: true,
      error: "",
    };
  } catch (error) {
    return {
      image: null,
      configured: true,
      error: error instanceof Error ? error.message : "Workers AI no pudo generar la imagen.",
    };
  }
}

async function searchPexelsStepImage(env, searchQuery) {
  if (!env.PEXELS_API_KEY) {
    return {
      image: null,
      configured: false,
      error: "Pexels no esta configurado en este worker.",
    };
  }

  try {
    const response = await fetch(
      `https://api.pexels.com/v1/search?query=${encodeURIComponent(searchQuery)}&per_page=6&orientation=portrait&size=medium`,
      {
        headers: {
          Authorization: env.PEXELS_API_KEY,
        },
      },
    );

    if (!response.ok) {
      const message = await response.text().catch(() => "");
      return {
        image: null,
        configured: true,
        error: `Pexels devolvio ${response.status}${message ? `: ${message}` : ""}`,
      };
    }

    const payload = await response.json().catch(() => ({}));
    const photo = Array.isArray(payload?.photos)
      ? payload.photos.find((candidate) => candidate?.src && !looksUnsafePublicImage(candidate))
      : null;
    if (!photo?.src) {
      return {
        image: null,
        configured: true,
        error: "Pexels no encontro una foto segura sin personas ni texto para esta busqueda.",
      };
    }

    return {
      image: {
        src: photo.src.large || photo.src.large2x || photo.src.portrait || photo.src.medium,
        mimeType: "image/jpeg",
        provider: "pexels",
        attributionLabel: photo.photographer
          ? `Foto de ${photo.photographer} en Pexels`
          : "Foto de apoyo en Pexels",
        attributionUrl: photo.url || "https://www.pexels.com",
      },
      configured: true,
      error: "",
    };
  } catch (error) {
    return {
      image: null,
      configured: true,
      error: error instanceof Error ? error.message : "Pexels no pudo devolver una foto.",
    };
  }
}

async function resolveVelocichefStepImage(env, body) {
  const prompt = buildVelocichefStepImagePrompt(body);
  const searchQuery = buildVelocichefStepSearchQuery(body);
  const providerErrors = [];

  const aiAttempt = await generateWorkersAiStepImage(env, prompt);
  if (aiAttempt.image) {
    return {
      ok: true,
      imageAvailable: true,
      supportAvailable: true,
      image: aiAttempt.image,
      provider: aiAttempt.image.provider,
      prompt,
      searchQuery,
      providerErrors,
    };
  }
  if (aiAttempt.configured && aiAttempt.error) providerErrors.push(aiAttempt.error);

  const pexelsAttempt = await searchPexelsStepImage(env, searchQuery);
  if (pexelsAttempt.image) {
    return {
      ok: true,
      imageAvailable: true,
      supportAvailable: true,
      image: pexelsAttempt.image,
      provider: pexelsAttempt.image.provider,
      prompt,
      searchQuery,
      providerErrors,
    };
  }
  if (pexelsAttempt.configured && pexelsAttempt.error) providerErrors.push(pexelsAttempt.error);

  const supportAvailable = Boolean(aiAttempt.configured || pexelsAttempt.configured);

  return {
    ok: true,
    imageAvailable: false,
    supportAvailable,
    image: null,
    prompt,
    searchQuery,
    providerErrors,
    error: supportAvailable
      ? (providerErrors[providerErrors.length - 1] || "No pude conseguir una imagen para este paso.")
      : "No hay un proveedor de ilustraciones configurado ahora mismo.",
  };
}

async function handleVelocichefApi(request, env, path) {
  if (path === VELOCICHEF_PUSH_KEY_PATH) {
    return jsonResponse({
      publicKey: env.VAPID_PUBLIC_KEY || "",
      configured: Boolean(env.VAPID_PUBLIC_KEY),
    });
  }

  if (path === VELOCICHEF_PUSH_SEND_PATH) {
    if (request.method === "OPTIONS") {
      return new Response("ok");
    }
    if (request.method !== "POST") {
      return jsonResponse({ ok: false, error: "Method not allowed" }, { status: 405 });
    }
    const authHeader = request.headers.get("authorization") || "";
    if (!env.VELOCICHEF_CRON_TOKEN || authHeader !== `Bearer ${env.VELOCICHEF_CRON_TOKEN}`) {
      return jsonResponse({ ok: false, error: "Unauthorized" }, { status: 401 });
    }
    try {
      const body = await request.json().catch(() => ({}));
      const limit = Math.max(1, Math.min(200, Number(body.limit || 50)));
      const result = await processDueVelocichefNotifications(env, limit);
      return jsonResponse(result);
    } catch (error) {
      return jsonResponse(
        { ok: false, error: error instanceof Error ? error.message : "No pude despachar avisos." },
        { status: 500 },
      );
    }
  }

  if (path === VELOCICHEF_STEP_IMAGE_PATH) {
    if (request.method === "OPTIONS") {
      return new Response("ok");
    }
    if (request.method !== "POST") {
      return jsonResponse({ ok: false, error: "Method not allowed" }, { status: 405 });
    }

    try {
      const body = await request.json().catch(() => ({}));
      const prompt = buildVelocichefStepImagePrompt(body);
      const searchQuery = buildVelocichefStepSearchQuery(body);
      const cached = await readVelocichefCachedImage(prompt, searchQuery);
      if (cached) return cached;

      const result = await resolveVelocichefStepImage(env, body);
      const response = jsonResponse(result, {
        headers: {
          "Cache-Control": result.imageAvailable
            ? "public, max-age=604800, s-maxage=604800"
            : "public, max-age=1800, s-maxage=1800",
        },
      });
      await writeVelocichefCachedImage(prompt, searchQuery, response.clone());
      return response;
    } catch (error) {
      return jsonResponse(
        { ok: false, error: error instanceof Error ? error.message : "No pude preparar la imagen del paso." },
        { status: 500 },
      );
    }
  }

  return null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const host = url.hostname;
    let path = url.pathname;
    const search = url.search;
    if (host === 'juegos.zaurio.es' && (path === '/bear/api' || path.startsWith('/bear/api/'))) {
      return handleBearAPI(request, env);
    }
    if (host === "juegos.zaurio.es" && /^\/bear\/music\/[A-Za-z0-9][A-Za-z0-9._-]*\.mp3$/.test(path) && (request.method === "GET" || request.method === "HEAD")) {
      return fetchBearMusicAsset(request, env, new URL(`/juegos.zaurio.es${path}${search}`, url.origin));
    }
    if (host === "herramientas.zaurio.es" && Object.hasOwn(dinoCompraAssets,path) && (request.method === "GET" || request.method === "HEAD")) {
      const [type, body] = dinoCompraAssets[path];
      return new Response(request.method === "HEAD" ? null : body, {
        headers: { "Content-Type": type + "; charset=utf-8", "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff" },
      });
    }

    if (path.toLowerCase() === "/dbt.exe") {
      return fetchPayslipUpdateAsset(request, env, "/payslip-updates/DBT.exe");
    }

    if (path.startsWith("/api/velocichef/")) {
      const response = await handleVelocichefApi(request, env, path);
      if (response) return response;
    }

    if (path.startsWith(PAYSLIP_UPDATES_PATH)) {
      return fetchPayslipUpdateAsset(request, env, path);
    }

    if (path === "/admin" || path === "/admin/" || path === "/admin.html") {
      if (host !== "zaurio.es") {
        return Response.redirect(`https://zaurio.es/admin${url.search}`, 302);
      }
      path = "/admin.html";
    }

    if (path === "/" || path.endsWith("/")) {
      path = `${path}index.html`;
    }

    let folder = "";

    if (path.startsWith("/shared/")) {
      const assetUrl = new URL(path, url.origin);
      return env.ASSETS.fetch(new Request(assetUrl, request));
    }

    if (host === "miercoles.zaurio.es") {
      folder = "/miercoles.zaurio.es";
    } else if (host === "secretos.zaurio.es") {
      folder = "/secretos.zaurio.es";
    } else if (host === "herramientas.zaurio.es") {
      folder = "/herramientas";
    } else if (host === "juegos.zaurio.es") {
      folder = "/juegos.zaurio.es";
    } else if (host === "zaurio.es" || host === "www.zaurio.es") {
      folder = "";
    } else {
      return new Response("Host no reconocido", { status: 404 });
    }

    const candidates = [];
    const hasExtension = /\.[a-z0-9]+$/i.test(path.split("/").pop() || "");

    candidates.push(folder + path);
    if (!hasExtension) {
      candidates.push(`${folder + path}.html`);
      candidates.push(`${folder + path}/index.html`);
    }

    for (const candidate of candidates) {
      const assetUrl = new URL(candidate + search, url.origin);
      const response = await env.ASSETS.fetch(new Request(assetUrl, request));
      if (response.status !== 404) {
        const isEmprezaurioBetaHtml =
          candidate === "/herramientas/emprezaurio/beta/index.html" &&
          (response.headers.get("content-type") || "").includes("text/html");

        if (isEmprezaurioBetaHtml) {
          const html = await response.text();
          const rewritten = rewriteEmprezaurioHtml(html);
          const headers = new Headers(response.headers);
          headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
          return new Response(rewritten, {
            status: response.status,
            statusText: response.statusText,
            headers,
          });
        }
        return response;
      }
    }

    return new Response("No encontrado", { status: 404 });
  },

  async scheduled(controller, env, ctx) {
    const limit = controller.cron === "* * * * *" ? 80 : 50;
    ctx.waitUntil(
      processDueVelocichefNotifications(env, limit).catch((error) => {
        console.error("VelociChef push cron failed:", error);
      }),
    );
  },
};
