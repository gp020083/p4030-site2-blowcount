const DEFAULT_GDRIVE_WEBAPP_URL =
  'https://script.google.com/macros/s/AKfycbx-bA8p5j4GPS-30Tfh59TFfSJfzyCxB4_TDJyS7Vu39LLAJVUOyHzCd-ld3psjKXLf2Q/exec';
const DEFAULT_GDRIVE_BRIDGE_SECRET = 'p4030-gdrive-db-2026';

export function getDriveConfig() {
  const url = String(process.env.GDRIVE_WEBAPP_URL || DEFAULT_GDRIVE_WEBAPP_URL).trim();
  const secret = String(process.env.GDRIVE_BRIDGE_SECRET || DEFAULT_GDRIVE_BRIDGE_SECRET).trim();
  return { url, secret };
}

export function getBridgeSecret() {
  return getDriveConfig().secret;
}

async function parseBridgeResponse(res, actionName) {
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    throw new Error(`Google Drive bridge ${actionName} returned non-JSON (HTTP ${res.status})`);
  }
  if (!res.ok || !json?.ok) {
    throw new Error(json?.error || `Google Drive ${actionName} failed (HTTP ${res.status})`);
  }
  return json;
}

export async function readDriveJson(key) {
  const { url, secret } = getDriveConfig();
  const target = `${url}?action=read&key=${encodeURIComponent(key)}&secret=${encodeURIComponent(secret)}`;
  const res = await fetch(target, {
    method: 'GET',
    redirect: 'follow',
    cache: 'no-store',
  });
  const json = await parseBridgeResponse(res, 'read');
  return json.data ?? null;
}

export async function listDriveJson(prefix) {
  const { url, secret } = getDriveConfig();
  const target = `${url}?action=listJson&prefix=${encodeURIComponent(prefix)}&secret=${encodeURIComponent(secret)}`;
  const res = await fetch(target, {
    method: 'GET',
    redirect: 'follow',
    cache: 'no-store',
  });
  const json = await parseBridgeResponse(res, 'listJson');
  return json.records && typeof json.records === 'object' ? json.records : {};
}

export async function writeDriveJson(key, data) {
  const { url, secret } = getDriveConfig();
  const res = await fetch(url, {
    method: 'POST',
    redirect: 'follow',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({
      secret,
      action: 'write',
      key,
      data,
    }),
  });
  return parseBridgeResponse(res, 'write');
}

export async function deleteDriveJson(key) {
  const { url, secret } = getDriveConfig();
  const res = await fetch(url, {
    method: 'POST',
    redirect: 'follow',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({
      secret,
      action: 'delete',
      key,
    }),
  });
  return parseBridgeResponse(res, 'delete');
}
