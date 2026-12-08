import { get } from '@vercel/blob';

const PC_REF_BLOB = 'blowcount/pc-reference.json';
const CMT_SNAP_BLOB = 'blowcount/cmt-snapshot.json';

function normSite2PileNo(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/^S2-/, '');
}

function isSite2Pile(p) {
  if (!p || typeof p !== 'object') return false;
  const site = String(p.site || '').trim().toLowerCase();
  const pno = String(p.pileNo || '').trim().toUpperCase();
  return site === 'site 2' || site === 's2' || site === 'site2' || pno.startsWith('S2-');
}

function isPipePile(p) {
  const ptype = String(p.pileType || '').trim().toLowerCase();
  const pno = normSite2PileNo(p.pileNo);
  return ptype.includes('pipe') || ptype === 'pp' || /^PP[A-D]\d{4}$/.test(pno);
}

function extractDateStr(val) {
  if (!val) return '';
  const m = String(val).trim().match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (!m) return '';
  return `${m[1].padStart(4, '0')}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
}

async function readBlobJson(pathname) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return null;
  try {
    const res = await get(pathname, { access: 'private', useCache: false });
    if (!res || res.statusCode !== 200 || !res.stream) return null;
    const txt = await new Response(res.stream).text();
    return txt ? JSON.parse(txt) : null;
  } catch {
    return null;
  }
}

function isConfiguredEnv(val) {
  const s = String(val || '').trim();
  return Boolean(s) && s !== '[SENSITIVE]';
}

async function fetchLiveCmt() {
  const baseUrl = (process.env.CMT_BASE_URL || '').replace(/\/+$/, '');
  const apiKey = process.env.CMT_API_KEY || '';
  const email = process.env.CMT_EMAIL || '';
  const password = process.env.CMT_PASSWORD || '';

  if (![baseUrl, apiKey, email, password].every(isConfiguredEnv)) {
    return null;
  }

  const authRes = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    }
  );
  if (!authRes.ok) {
    throw new Error(`Auth failed (${authRes.status})`);
  }
  const authJson = await authRes.json();
  const idToken = authJson.idToken;
  if (!idToken) {
    throw new Error('Missing idToken');
  }

  const [pilesRes, materialsRes] = await Promise.all([
    fetch(`${baseUrl}/api/piles`, { headers: { Authorization: `Bearer ${idToken}` } }),
    fetch(`${baseUrl}/api/materials`, { headers: { Authorization: `Bearer ${idToken}` } }),
  ]);

  if (!pilesRes.ok) {
    throw new Error(`CMT piles failed (${pilesRes.status})`);
  }

  const pilesRaw = await pilesRes.json();
  const pilesArr = Array.isArray(pilesRaw)
    ? pilesRaw
    : Array.isArray(pilesRaw?.piles)
      ? pilesRaw.piles
      : Array.isArray(pilesRaw?.data)
        ? pilesRaw.data
        : [];

  const piles = {};
  for (const p of pilesArr) {
    if (!isSite2Pile(p) || isPipePile(p)) continue;
    const pileNo = normSite2PileNo(p.pileNo);
    if (!pileNo) continue;

    const segments = [];
    for (let idx = 1; idx <= 6; idx++) {
      const pref = `seg${idx}_`;
      const serial = String(p[`${pref}serialNo`] || '').trim().toUpperCase();
      const length = p[`${pref}length`] != null ? Number(p[`${pref}length`]) : null;
      const drivingDate = extractDateStr(p[`${pref}drivingDate`]);
      if (serial || (Number.isFinite(length) && length > 0)) {
        segments.push({
          idx,
          serial,
          length: Number.isFinite(length) ? length : null,
          drivingDate,
        });
      }
    }

    piles[pileNo] = {
      pileNo,
      block: String(p.block || '').trim(),
      status: String(p.status || '').trim(),
      preBoringRequired: String(p.preBoringRequired || '').trim(),
      asBuiltPreBoreDepth: p.asBuiltPreBoreDepth != null ? Number(p.asBuiltPreBoreDepth) : null,
      currentDrivingDepth: p.currentDrivingDepth != null ? Number(p.currentDrivingDepth) : null,
      asBuiltPileLength: p.asBuiltPileLength != null ? Number(p.asBuiltPileLength) : null,
      commencementDate: extractDateStr(p.commencementDate),
      segments,
    };
  }

  const materials = {};
  if (materialsRes.ok) {
    const matsRaw = await materialsRes.json();
    const matsArr = Array.isArray(matsRaw)
      ? matsRaw
      : Array.isArray(matsRaw?.materials)
        ? matsRaw.materials
        : Array.isArray(matsRaw?.data)
          ? matsRaw.data
          : [];

    for (const m of matsArr) {
      if (!m || typeof m !== 'object') continue;
      const serial = String(m.controlSerialNo || m.serialNo || m.serial || '')
        .trim()
        .toUpperCase();
      if (!serial) continue;
      const length = Number(m.segmentLength);
      materials[serial] = {
        length: Number.isFinite(length) ? length : null,
        status: String(m.status || '').trim(),
        usedPile: String(m.usedInPile || m.pileNo || m.assignedPile || '').trim().toUpperCase(),
      };
    }
  }

  return {
    source: 'live',
    syncedAt: new Date().toISOString(),
    piles,
    materials,
  };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method && req.method !== 'GET') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  const pcRefPromise = readBlobJson(PC_REF_BLOB);

  let liveError = '';
  try {
    const liveData = await fetchLiveCmt();
    if (liveData) {
      const pcRef = await pcRefPromise;
      res.status(200).json({
        ok: true,
        source: liveData.source,
        syncedAt: liveData.syncedAt,
        pilesCount: Object.keys(liveData.piles).length,
        materialsCount: Object.keys(liveData.materials).length,
        piles: liveData.piles,
        materials: liveData.materials,
        pcReference: pcRef || null,
      });
      return;
    }
  } catch (err) {
    liveError = err instanceof Error ? err.message : 'Live CMT fetch failed';
  }

  // Fallback to PC-synced snapshot in Vercel Blob
  const [snap, pcRef] = await Promise.all([readBlobJson(CMT_SNAP_BLOB), pcRefPromise]);
  if (snap && snap.piles && snap.materials) {
    res.status(200).json({
      ok: true,
      source: 'pc_snapshot',
      syncedAt: snap.syncedAt || new Date().toISOString(),
      pilesCount: Object.keys(snap.piles).length,
      materialsCount: Object.keys(snap.materials).length,
      piles: snap.piles,
      materials: snap.materials,
      pcReference: pcRef || null,
    });
    return;
  }

  res.status(503).json({
    ok: false,
    error: liveError || 'CMT live credentials not configured and PC snapshot not yet uploaded',
  });
}
