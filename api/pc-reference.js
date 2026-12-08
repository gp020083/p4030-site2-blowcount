import { get, put } from '@vercel/blob';

const PC_REF_BLOB = 'blowcount/pc-reference.json';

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

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  const token = process.env.BLOB_READ_WRITE_TOKEN || '';
  if (!token) {
    res.status(500).json({ ok: false, error: 'Missing BLOB_READ_WRITE_TOKEN' });
    return;
  }

  try {
    if (req.method === 'GET') {
      const data = await readBlobJson(PC_REF_BLOB);
      res.status(200).json({ ok: true, data: data || null });
      return;
    }

    if (req.method === 'POST' || req.method === 'PUT') {
      const auth = String(req.headers?.authorization || '');
      const expected = `Bearer ${token}`;
      if (auth !== expected) {
        res.status(401).json({ ok: false, error: 'Unauthorized' });
        return;
      }

      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      if (!body || typeof body !== 'object') {
        res.status(400).json({ ok: false, error: 'Invalid JSON payload' });
        return;
      }

      const payload = {
        generatedAt: body.generatedAt || new Date().toISOString(),
        summaryFileName: String(body.summaryFileName || ''),
        summaryByPile: body.summaryByPile && typeof body.summaryByPile === 'object' ? body.summaryByPile : {},
        archivedByPile: body.archivedByPile && typeof body.archivedByPile === 'object' ? body.archivedByPile : {},
      };

      await put(PC_REF_BLOB, JSON.stringify(payload), {
        access: 'private',
        contentType: 'application/json',
        allowOverwrite: true,
        addRandomSuffix: false,
      });

      res.status(200).json({
        ok: true,
        summaryCount: Object.keys(payload.summaryByPile).length,
        archivedCount: Object.keys(payload.archivedByPile).length,
      });
      return;
    }

    res.status(405).json({ ok: false, error: 'Method not allowed' });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'PC reference sync failure',
    });
  }
}
