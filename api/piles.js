import { del, get, put } from '@vercel/blob';

const INDEX_BLOB = 'blowcount/index.json';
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

async function readBlobJson(pathname) {
  try {
    const res = await get(pathname, { access: 'private', useCache: false });
    if (!res || res.statusCode !== 200 || !res.stream) return null;
    const text = await new Response(res.stream).text();
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

async function writeBlobJson(pathname, data) {
  await put(pathname, JSON.stringify(data), {
    access: 'private',
    contentType: 'application/json',
    allowOverwrite: true,
    addRandomSuffix: false,
  });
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

  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    res.status(500).json({ ok: false, error: 'Missing BLOB_READ_WRITE_TOKEN' });
    return;
  }

  try {
    if (req.method === 'GET') {
      const pileParam = sanitizePileNo(req.query?.pile);
      const wantAll = req.query?.all === '1' || req.query?.all === 'true';
      const since = Number(req.query?.since || 0);

      if (pileParam) {
        const record = await readBlobJson(pileBlobPath(pileParam));
        res.status(200).json({ ok: true, record });
        return;
      }

      const index = (await readBlobJson(INDEX_BLOB)) || {};
      if (!wantAll) {
        res.status(200).json({ ok: true, index });
        return;
      }

      const targetKeys = Object.keys(index).filter((k) => {
        if (!since) return true;
        return Number(index[k]?.updatedAt || 0) > since;
      });

      const records = {};
      await Promise.all(
        targetKeys.map(async (k) => {
          const rec = await readBlobJson(pileBlobPath(k));
          if (rec) records[k] = rec;
        })
      );

      res.status(200).json({ ok: true, index, records });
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
      const existing = await readBlobJson(pileBlobPath(pileNo));
      if (!force && existing && typeof existing.updatedAt === 'number' && existing.updatedAt > updatedAt) {
        res.status(200).json({ ok: true, conflict: true, record: existing });
        return;
      }

      await writeBlobJson(pileBlobPath(pileNo), cleanRecord);

      const index = (await readBlobJson(INDEX_BLOB)) || {};
      index[pileNo] = summarizeRecord(cleanRecord);
      await writeBlobJson(INDEX_BLOB, index);

      res.status(200).json({ ok: true, conflict: false, record: cleanRecord, summary: index[pileNo] });
      return;
    }

    if (req.method === 'DELETE') {
      const pileNo = sanitizePileNo(req.query?.pile || req.body?.pileNo);
      if (!pileNo) {
        res.status(400).json({ ok: false, error: 'Missing pile parameter' });
        return;
      }
      try {
        await del(pileBlobPath(pileNo));
      } catch {
        // Ignore if blob did not exist
      }
      const index = (await readBlobJson(INDEX_BLOB)) || {};
      if (index[pileNo]) {
        delete index[pileNo];
        await writeBlobJson(INDEX_BLOB, index);
      }
      res.status(200).json({ ok: true, deleted: pileNo });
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
