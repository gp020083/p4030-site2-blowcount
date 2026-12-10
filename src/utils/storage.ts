import {
  CmtPileRef,
  CmtReferenceBundle,
  DEFAULT_MACHINES,
  DepthRow,
  PileRecord,
  SectionEntry,
  SummaryPileRef,
} from '../types';

const KEYS = {
  PILES: 's2bc_piles_v1',
  DIRTY: 's2bc_dirty_piles_v1',
  CMT_CACHE: 's2bc_cmt_cache_v1',
  ACTIVE_PILE: 's2bc_active_pile_v1',
  MACHINES: 's2bc_machines_v1',
  THEME: 's2bc_theme_v1',
  HIDE_TIME: 's2bc_hide_time_v1',
  BEEP: 's2bc_beep_v1',
  DEVICE_LABEL: 's2bc_device_label_v1',
  AUDIO_SENS: 's2bc_audio_sens_v1',
  AUDIO_CD: 's2bc_audio_cd_v1',
};

export function createEmptySections(): SectionEntry[] {
  return Array.from({ length: 6 }, (_, i) => ({
    idx: i + 1,
    serialNo: '',
    length: '',
    drivenDepth: '',
  }));
}

export function defaultPileSizeForBlock(block: string): string {
  const b = (block || '').toLowerCase();
  if (b.includes('block b') || b === 'b') return '305x305x180kg/m';
  return '305x305x223kg/m';
}

export function createEmptyRow(depth: string, defaultPlant = 'PR06 / HH-05A', defaultDrop = '0.5m'): DepthRow {
  return {
    depth,
    blows: 0,
    plant: defaultPlant,
    drop: defaultDrop,
    date: '',
    time: '',
    mode: 'hammer',
  };
}

export function createBlankPileRecord(
  pileNo: string,
  cmtRef?: CmtPileRef | null,
  summaryRef?: SummaryPileRef | null,
): PileRecord {
  const cleanPile = pileNo.trim().toUpperCase().replace(/^S2-/, '');
  const block = cmtRef?.block || '';
  const pileSize = summaryRef?.pileSize || defaultPileSizeForBlock(block);
  const gl = summaryRef?.groundLevel != null ? Number(summaryRef.groundLevel).toFixed(2) : '';
  const col = summaryRef?.cutOffLevel != null ? Number(summaryRef.cutOffLevel).toFixed(3).replace(/0+$/, '').replace(/\.$/, '') : '';

  const sections = createEmptySections();
  if (cmtRef?.segments?.length) {
    for (const seg of cmtRef.segments) {
      if (seg.idx >= 1 && seg.idx <= 6) {
        sections[seg.idx - 1] = {
          idx: seg.idx,
          serialNo: seg.serial || '',
          length: seg.length != null ? String(seg.length) : '',
          drivenDepth: '',
          fromCmt: true,
          cmtSerialNo: seg.serial || '',
          cmtLength: seg.length ?? null,
        };
      }
    }
  }

  return {
    pileNo: cleanPile,
    block,
    pileSize,
    projectNo: '20240200',
    bdRef: 'N/A',
    groundLevel: gl,
    cutOffLevel: col,
    commencementDate: cmtRef?.commencementDate || '',
    completionDate: '',
    sections,
    rows: {},
    setMemo: {
      stage: '',
      date: '',
      time: '',
      hammerWeight: '16T',
      dropHeight: '',
      cpCq: '',
      set10Blows: '',
      grossLength: '',
      embeddedLength: '',
      remarks: '',
    },
    updatedAt: Date.now(),
    deviceLabel: loadDeviceLabel(),
  };
}

export function enrichRecordWithReference(
  rec: PileRecord,
  cmtRef?: CmtPileRef | null,
  summaryRef?: SummaryPileRef | null,
): PileRecord {
  const next = { ...rec, sections: rec.sections.map((s) => ({ ...s })) };
  if (!next.block && cmtRef?.block) next.block = cmtRef.block;
  if (!next.pileSize) next.pileSize = summaryRef?.pileSize || defaultPileSizeForBlock(next.block);
  if (!next.groundLevel && summaryRef?.groundLevel != null) {
    next.groundLevel = Number(summaryRef.groundLevel).toFixed(2);
  }
  if (!next.cutOffLevel && summaryRef?.cutOffLevel != null) {
    next.cutOffLevel = Number(summaryRef.cutOffLevel).toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
  }
  if (!next.commencementDate && cmtRef?.commencementDate) {
    next.commencementDate = cmtRef.commencementDate;
  }
  if (cmtRef?.segments?.length) {
    for (const seg of cmtRef.segments) {
      if (seg.idx >= 1 && seg.idx <= 6) {
        const cur = next.sections[seg.idx - 1];
        if (!cur.serialNo && !cur.length) {
          cur.serialNo = seg.serial || '';
          cur.length = seg.length != null ? String(seg.length) : '';
          cur.fromCmt = true;
        }
        cur.cmtSerialNo = seg.serial || '';
        cur.cmtLength = seg.length ?? null;
      }
    }
  }
  return next;
}

export function loadLocalPiles(): Record<string, PileRecord> {
  try {
    const raw = localStorage.getItem(KEYS.PILES);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveLocalPile(record: PileRecord): void {
  const all = loadLocalPiles();
  all[record.pileNo] = record;
  localStorage.setItem(KEYS.PILES, JSON.stringify(all));
}

export function deleteLocalPile(pileNo: string): void {
  const all = loadLocalPiles();
  delete all[pileNo];
  localStorage.setItem(KEYS.PILES, JSON.stringify(all));
  removeDirtyPile(pileNo);
}

export function loadDirtyPiles(): string[] {
  try {
    const raw = localStorage.getItem(KEYS.DIRTY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function markPileDirty(pileNo: string): void {
  const set = new Set(loadDirtyPiles());
  set.add(pileNo);
  localStorage.setItem(KEYS.DIRTY, JSON.stringify(Array.from(set)));
}

export function removeDirtyPile(pileNo: string): void {
  const next = loadDirtyPiles().filter((p) => p !== pileNo);
  localStorage.setItem(KEYS.DIRTY, JSON.stringify(next));
}

export function loadCmtCache(): CmtReferenceBundle | null {
  try {
    const raw = localStorage.getItem(KEYS.CMT_CACHE);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveCmtCache(bundle: CmtReferenceBundle): void {
  try {
    localStorage.setItem(KEYS.CMT_CACHE, JSON.stringify(bundle));
  } catch {
    // Ignore quota errors
  }
}

export function loadActivePileNo(): string {
  return localStorage.getItem(KEYS.ACTIVE_PILE) || '';
}

export function saveActivePileNo(pileNo: string): void {
  localStorage.setItem(KEYS.ACTIVE_PILE, pileNo);
}

export function loadMachines(): string[] {
  try {
    const raw = localStorage.getItem(KEYS.MACHINES);
    if (!raw) return DEFAULT_MACHINES;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length ? parsed : DEFAULT_MACHINES;
  } catch {
    return DEFAULT_MACHINES;
  }
}

export function saveMachines(machines: string[]): void {
  localStorage.setItem(KEYS.MACHINES, JSON.stringify(machines));
}

export function loadTheme(): 'light' | 'dark' {
  return localStorage.getItem(KEYS.THEME) === 'dark' ? 'dark' : 'light';
}

export function saveTheme(theme: 'light' | 'dark'): void {
  localStorage.setItem(KEYS.THEME, theme);
}

export function loadHideTime(): boolean {
  return localStorage.getItem(KEYS.HIDE_TIME) === '1';
}

export function saveHideTime(hide: boolean): void {
  localStorage.setItem(KEYS.HIDE_TIME, hide ? '1' : '0');
}

export function loadBeep(): boolean {
  return localStorage.getItem(KEYS.BEEP) !== '0';
}

export function saveBeep(enabled: boolean): void {
  localStorage.setItem(KEYS.BEEP, enabled ? '1' : '0');
}

export function loadDeviceLabel(): string {
  return localStorage.getItem(KEYS.DEVICE_LABEL) || '';
}

export function saveDeviceLabel(label: string): void {
  localStorage.setItem(KEYS.DEVICE_LABEL, label);
}

export function loadAudioSensitivity(): number {
  const n = Number(localStorage.getItem(KEYS.AUDIO_SENS));
  if (!Number.isFinite(n) || n < 1000) return 1000;
  return Math.min(10000, Math.round(n));
}

export function saveAudioSensitivity(val: number): void {
  const clamped = Math.max(1000, Math.min(10000, Math.round(val)));
  localStorage.setItem(KEYS.AUDIO_SENS, String(clamped));
}

export function loadAudioCooldown(): number {
  const n = Number(localStorage.getItem(KEYS.AUDIO_CD));
  if (!Number.isFinite(n) || n < 150) return 400;
  return Math.min(2000, Math.round(n));
}

export function saveAudioCooldown(val: number): void {
  const clamped = Math.max(150, Math.min(2000, Math.round(val)));
  localStorage.setItem(KEYS.AUDIO_CD, String(clamped));
}

export function getEffectiveDepthText(row: DepthRow | undefined, slotKey: string): string {
  const raw = (row?.depth ?? '').trim();
  return raw || slotKey;
}

export function getEffectiveDepthNum(row: DepthRow | undefined, slotKey: string): number {
  const n = parseFloat(getEffectiveDepthText(row, slotKey));
  return Number.isFinite(n) ? n : parseFloat(slotKey) || 0;
}

export function getRowStats(record: PileRecord): {
  maxDepth: number;
  totalBlows: number;
  earliestDate: string;
  latestDate: string;
} {
  let maxDepth = 0;
  let totalBlows = 0;
  let earliestDate = record.commencementDate || '';
  let latestDate = record.completionDate || '';

  for (const [slotKey, r] of Object.entries(record.rows || {})) {
    if (!r) continue;
    const active = r.blows > 0 || r.mode === 'vibratory' || r.mode === 'prebore' || Boolean(r.date);
    if (!active) continue;
    const num = getEffectiveDepthNum(r, slotKey);
    if (num > maxDepth) maxDepth = num;
    totalBlows += r.blows || 0;
    if (r.date) {
      if (!earliestDate || r.date < earliestDate) earliestDate = r.date;
      if (!latestDate || r.date > latestDate) latestDate = r.date;
    }
  }
  return { maxDepth, totalBlows, earliestDate, latestDate };
}

export function getNowDateAndTime(): { date: string; time: string } {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  return { date: `${yyyy}-${mm}-${dd}`, time: `${hh}:${min}` };
}
