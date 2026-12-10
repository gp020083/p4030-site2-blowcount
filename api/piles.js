import { readDriveJson, listDriveJson, writeDriveJson, deleteDriveJson } from './_gdrive.js';

const INDEX_BLOB = 'blowcount/index.json';
const PILE_LIST_PREFIX = 'blowcount/piles';
const PILE_BLOB_PREFIX = 'blowcount/piles/';

function sanitizePileNo(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/^S2-/, '')
    .replace(/[^A-Z0-9_-]/g, '');
}

function pileBlobPath(pileNo) {
  return `${PILE_BLOB_PREFIX}${pileNo}.json`;
}

async function readDriveSafe(pathname) {
  try {
    return await readDriveJson(pathname);
  } catch {
    return null;
  }
}

function summarizeRecord(record) {
  const rows = record?.rows && typeof record.rows === 'object' ? Object.values(record.rows) : [];
  let maxDepth = 0;
  let totalBlows = 0;
  let earliestDate = record?.commencementDate || '';
  let latestDate = record?.completionDate || '';
  const dateSet = new Set();
  if (record?.commencementDate) dateSet.add(String(record.commencementDate).slice(0, 10));
  if (record?.completionDate) dateSet.add(String(record.completionDate).slice(0, 10));
  if (record?.setMemo?.date) dateSet.add(String(record.setMemo.date).slice(0, 10));

  for (const r of rows) {
    if (!r) continue;
    const d = parseFloat(r.depth);
    const hasActivity = (Number(r.blows) || 0) > 0 || r.mode === 'vibratory' || r.mode === 'prebore' || Boolean(r.date);
    if (!hasActivity) continue;
    if (Number.isFinite(d) && d > maxDepth) maxDepth = d;
    totalBlows += Number(r.blows) || 0;
    if (r.date) {
      dateSet.add(String(r.date).slice(0, 10));
      if (!earliestDate || r.date < earliestDate) earliestDate = r.date;
      if (!latestDate || r.date > latestDate) latestDate = r.date;
    }
  }

  const sectionsCount = Array.isArray(record?.sections)
    ? record.sections.filter((s) => s && (s.serialNo || parseFloat(s.length) > 0)).length
    : 0;

  return {
    pileNo: record.pileNo,
    block: record.block || '',
    updatedAt: Number(record.updatedAt) || Date.now(),
    commencementDate: earliestDate,
    latestDate,
    maxDepth,
    totalBlows,
    sectionsCount,
    hasSetMemo: Boolean(record?.setMemo?.stage || record?.setMemo?.set10Blows),
    deviceLabel: record.deviceLabel || '',
    activeDates: Array.from(dateSet).filter((dt) => /^\d{4}-\d{2}-\d{2}$/.test(dt)).sort(),
  };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  try {
    if (req.method === 'GET') {
      const pileParam = sanitizePileNo(req.query?.pile);
      const wantAll = req.query?.all === '1' || req.query?.all === 'true';
      const since = Number(req.query?.since || 0);

      if (pileParam) {
        const record = await readDriveSafe(pileBlobPath(pileParam));
        res.status(200).json({ ok: true, storage: 'gdrive', record });
        return;
      }

      if (!wantAll) {
        const index = (await readDriveSafe(INDEX_BLOB)) || {};
        res.status(200).json({ ok: true, storage: 'gdrive', index });
        return;
      }

      const [indexRaw, allRecords] = await Promise.all([
        readDriveSafe(INDEX_BLOB),
        listDriveJson(PILE_LIST_PREFIX),
      ]);
      const index = indexRaw || {};
      const records = {};
      for (const [k, rec] of Object.entries(allRecords || {})) {
        if (!rec) continue;
        if (since > 0) {
          const ts = Number(rec?.updatedAt || index[k]?.updatedAt || 0);
          if (ts <= since) continue;
        }
        records[k] = rec;
      }

      res.status(200).json({ ok: true, storage: 'gdrive', index, records });
      return;
    }

    if (req.method === 'PUT' || req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      const pileNo = sanitizePileNo(body?.pileNo || body?.record?.pileNo);
      const record = body?.record;
      const updatedAt = Number(body?.updatedAt || record?.updatedAt);
      const force = Boolean(body?.force);

      if (!pileNo || !record || !Number.isFinite(updatedAt)) {
        res.status(400).json({ ok: false, error: 'Invalid payload: pileNo, record, and numeric updatedAt required' });
        return;
      }

      const cleanRecord = { ...record, pileNo, updatedAt };
      const existing = await readDriveSafe(pileBlobPath(pileNo));
      if (!force && existing && typeof existing.updatedAt === 'number' && existing.updatedAt > updatedAt) {
        res.status(200).json({ ok: true, storage: 'gdrive', conflict: true, record: existing });
        return;
      }

      await writeDriveJson(pileBlobPath(pileNo), cleanRecord);

      const index = (await readDriveSafe(INDEX_BLOB)) || {};
      index[pileNo] = summarizeRecord(cleanRecord);
      await writeDriveJson(INDEX_BLOB, index);

      res.status(200).json({ ok: true, storage: 'gdrive', conflict: false, record: cleanRecord, summary: index[pileNo] });
      return;
    }

    if (req.method === 'DELETE') {
      const pileNo = sanitizePileNo(req.query?.pile || req.body?.pileNo);
      if (!pileNo) {
        res.status(400).json({ ok: false, error: 'Missing pile parameter' });
        return;
      }
      try {
        await deleteDriveJson(pileBlobPath(pileNo));
      } catch {
        // Ignore if file did not exist
      }
      const index = (await readDriveSafe(INDEX_BLOB)) || {};
      if (index[pileNo]) {
        delete index[pileNo];
        await writeDriveJson(INDEX_BLOB, index);
      }
      res.status(200).json({ ok: true, storage: 'gdrive', deleted: pileNo });
      return;
    }

    res.status(405).json({ ok: false, error: 'Method not allowed' });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Cloud sync failure',
    });
  }
}
