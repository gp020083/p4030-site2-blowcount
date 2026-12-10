import { getBridgeSecret, readDriveJson, writeDriveJson } from './_gdrive.js';

const PC_REF_BLOB = 'blowcount/pc-reference.json';
const CMT_SNAP_BLOB = 'blowcount/cmt-snapshot.json';

async function readDriveSafe(pathname) {
  try {
    return await readDriveJson(pathname);
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  const target = String(req.query?.target || 'pc').toLowerCase();
  const blobPath = target === 'cmt' ? CMT_SNAP_BLOB : PC_REF_BLOB;

  try {
    if (req.method === 'GET') {
      const data = await readDriveSafe(blobPath);
      res.status(200).json({ ok: true, storage: 'gdrive', target, data: data || null });
      return;
    }

    if (req.method === 'POST' || req.method === 'PUT') {
      const auth = String(req.headers?.authorization || '').trim();
      const allowedTokens = [
        getBridgeSecret(),
        process.env.P4030_SYNC_SECRET,
        process.env.BLOB_READ_WRITE_TOKEN,
      ]
        .map((t) => String(t || '').trim())
        .filter(Boolean);

      const authorized = allowedTokens.some((tok) => auth === `Bearer ${tok}`);
      if (!authorized) {
        res.status(401).json({ ok: false, error: 'Unauthorized' });
        return;
      }

      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      if (!body || typeof body !== 'object') {
        res.status(400).json({ ok: false, error: 'Invalid JSON payload' });
        return;
      }

      if (target === 'cmt') {
        const payload = {
          syncedAt: body.syncedAt || new Date().toISOString(),
          sourceMode: String(body.sourceMode || 'pc_snapshot'),
          piles: body.piles && typeof body.piles === 'object' ? body.piles : {},
          materials: body.materials && typeof body.materials === 'object' ? body.materials : {},
        };

        await writeDriveJson(CMT_SNAP_BLOB, payload);

        res.status(200).json({
          ok: true,
          storage: 'gdrive',
          target: 'cmt',
          pilesCount: Object.keys(payload.piles).length,
          materialsCount: Object.keys(payload.materials).length,
        });
        return;
      }

      const payload = {
        generatedAt: body.generatedAt || new Date().toISOString(),
        summaryFileName: String(body.summaryFileName || ''),
        summaryByPile: body.summaryByPile && typeof body.summaryByPile === 'object' ? body.summaryByPile : {},
        archivedByPile: body.archivedByPile && typeof body.archivedByPile === 'object' ? body.archivedByPile : {},
        dailyActivePiles: body.dailyActivePiles && typeof body.dailyActivePiles === 'object' ? body.dailyActivePiles : {},
      };

      await writeDriveJson(PC_REF_BLOB, payload);

      res.status(200).json({
        ok: true,
        storage: 'gdrive',
        target: 'pc',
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
