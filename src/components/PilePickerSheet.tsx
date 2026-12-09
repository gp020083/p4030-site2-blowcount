import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Copy,
  Layers,
  Search,
  X,
} from 'pulsoicon-react';
import { CloudPileIndexItem, CmtReferenceBundle, PileRecord } from '../types';
import { getEffectiveDepthNum, getNowDateAndTime } from '../utils/storage';
import { fetchAllCloudPiles } from '../utils/sync';

interface PilePickerSheetProps {
  open: boolean;
  initialMode?: 'search' | 'date';
  onClose: () => void;
  currentPileNo: string;
  cmtRef: CmtReferenceBundle | null;
  localPiles: Record<string, PileRecord>;
  cloudIndex: Record<string, CloudPileIndexItem>;
  onSelectPile: (pileNo: string) => void;
  isDark: boolean;
}

interface DailyPileEntry {
  pileNo: string;
  block: string;
  minDepth: number | null;
  maxDepth: number | null;
  blows: number;
  hasVib: boolean;
  plants: string[];
  hasCloudOrLocalDetail: boolean;
  hasCloudIndexOnly: boolean;
  setStage: string;
  cmtSegments: string[];
  cmtCommenced: boolean;
  archivedDepth: number | null;
  overallDepth: number | null;
}

function normalizeIsoDate(raw?: string | null): string {
  if (!raw) return '';
  const m = String(raw).trim().match(/^(\d{4})[./-](\d{1,2})[./-](\d{1,2})/);
  if (!m) return '';
  return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
}

function shiftIsoDate(iso: string, deltaDays: number): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
  d.setDate(d.getDate() + deltaDays);
  const y = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${mm}-${dd}`;
}

export const PilePickerSheet: React.FC<PilePickerSheetProps> = ({
  open,
  initialMode = 'search',
  onClose,
  currentPileNo,
  cmtRef,
  localPiles,
  cloudIndex,
  onSelectPile,
  isDark,
}) => {
  const todayIso = getNowDateAndTime().date;
  const [mode, setMode] = useState<'search' | 'date'>(initialMode);
  const [query, setQuery] = useState('');
  const [blockFilter, setBlockFilter] = useState<'ALL' | 'Block A' | 'Block B' | 'Podium' | 'SAVED'>('ALL');
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [cloudRecords, setCloudRecords] = useState<Record<string, PileRecord>>({});
  const [loadingCloudAll, setLoadingCloudAll] = useState(false);
  const [copiedDayMsg, setCopiedDayMsg] = useState(false);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
    }
  }, [open, initialMode]);

  useEffect(() => {
    if (!open || mode !== 'date' || !navigator.onLine) return;
    let cancelled = false;
    setLoadingCloudAll(true);
    fetchAllCloudPiles()
      .then((res) => {
        if (!cancelled && res?.records) {
          setCloudRecords(res.records);
        }
      })
      .catch(() => {
        // Fallback smoothly to localPiles + cloudIndex + cmtRef
      })
      .finally(() => {
        if (!cancelled) setLoadingCloudAll(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, mode]);

  const items = useMemo(() => {
    const allNos = new Set<string>();
    if (cmtRef?.piles) {
      Object.keys(cmtRef.piles).forEach((k) => allNos.add(k));
    }
    Object.keys(localPiles).forEach((k) => allNos.add(k));
    Object.keys(cloudIndex).forEach((k) => allNos.add(k));

    const list = Array.from(allNos).map((pileNo) => {
      const cmt = cmtRef?.piles?.[pileNo];
      const archived = cmtRef?.pcReference?.archivedByPile?.[pileNo];
      const cloud = cloudIndex[pileNo];
      const local = localPiles[pileNo];
      const block = cmt?.block || cloud?.block || local?.block || '';
      const hasSaved = Boolean(local || cloud);
      return {
        pileNo,
        block,
        status: cmt?.status || '',
        cmtDepth: cmt?.currentDrivingDepth ?? null,
        archivedDepth: archived?.latestDepth ?? null,
        archivedDate: archived?.latestDate || '',
        cloudDepth: cloud?.maxDepth ?? null,
        hasSaved,
      };
    });

    const q = query.trim().toUpperCase().replace(/^S2-/, '');
    return list
      .filter((it) => {
        if (blockFilter === 'SAVED' && !it.hasSaved && it.archivedDepth == null) return false;
        if (blockFilter !== 'ALL' && blockFilter !== 'SAVED' && it.block !== blockFilter) return false;
        if (q && !it.pileNo.includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        if (blockFilter === 'SAVED') {
          const scoreA = a.hasSaved ? 1 : 0;
          const scoreB = b.hasSaved ? 1 : 0;
          if (scoreA !== scoreB) return scoreB - scoreA;
        }
        return a.pileNo.localeCompare(b.pileNo, undefined, { numeric: true, sensitivity: 'base' });
      })
      .slice(0, 120);
  }, [cmtRef, localPiles, cloudIndex, query, blockFilter]);

  // Build complete date -> piles index combining App local/cloud records, cloudIndex, CMT, and archived PDFs
  const byDateMap = useMemo(() => {
    const map: Record<string, Record<string, DailyPileEntry>> = {};

    const ensureEntry = (dateIso: string, pileNo: string): DailyPileEntry => {
      if (!map[dateIso]) map[dateIso] = {};
      if (!map[dateIso][pileNo]) {
        const cmt = cmtRef?.piles?.[pileNo];
        const cloud = cloudIndex[pileNo];
        const local = localPiles[pileNo];
        const remote = cloudRecords[pileNo];
        const block = cmt?.block || local?.block || remote?.block || cloud?.block || '';
        const overallDepth =
          remote || local
            ? null
            : cloud?.maxDepth ?? cmt?.currentDrivingDepth ?? null;

        map[dateIso][pileNo] = {
          pileNo,
          block,
          minDepth: null,
          maxDepth: null,
          blows: 0,
          hasVib: false,
          plants: [],
          hasCloudOrLocalDetail: false,
          hasCloudIndexOnly: false,
          setStage: '',
          cmtSegments: [],
          cmtCommenced: false,
          archivedDepth: null,
          overallDepth,
        };
      }
      return map[dateIso][pileNo];
    };

    const allNos = new Set<string>([
      ...Object.keys(localPiles),
      ...Object.keys(cloudRecords),
      ...Object.keys(cloudIndex),
      ...Object.keys(cmtRef?.piles || {}),
      ...Object.keys(cmtRef?.pcReference?.archivedByPile || {}),
    ]);

    for (const pileNo of allNos) {
      const local = localPiles[pileNo];
      const remote = cloudRecords[pileNo];
      const rec =
        local && remote
          ? remote.updatedAt > local.updatedAt
            ? remote
            : local
          : local || remote;

      if (rec) {
        const rows = Object.entries(rec.rows || {});
        for (const [slotKey, r] of rows) {
          if (!r) continue;
          const active = r.blows > 0 || r.mode === 'vibratory' || r.mode === 'prebore' || Boolean(r.date);
          if (!active) continue;
          const rDate = normalizeIsoDate(r.date) || normalizeIsoDate(rec.commencementDate);
          if (!rDate) continue;
          const entry = ensureEntry(rDate, pileNo);
          entry.hasCloudOrLocalDetail = true;
          const dNum = getEffectiveDepthNum(r, slotKey);
          if (entry.minDepth == null || dNum < entry.minDepth) entry.minDepth = dNum;
          if (entry.maxDepth == null || dNum > entry.maxDepth) entry.maxDepth = dNum;
          entry.blows += r.blows || 0;
          if (r.mode === 'vibratory') entry.hasVib = true;
          if (r.plant && !entry.plants.includes(r.plant)) entry.plants.push(r.plant);
        }

        const setDate = normalizeIsoDate(rec.setMemo?.date);
        if (setDate && (rec.setMemo?.stage || rec.setMemo?.set10Blows)) {
          const entry = ensureEntry(setDate, pileNo);
          entry.hasCloudOrLocalDetail = true;
          entry.setStage = rec.setMemo.stage || '收錘備忘';
        }
      } else if (cloudIndex[pileNo]) {
        const cIdx = cloudIndex[pileNo];
        const dates = new Set<string>();
        (cIdx.activeDates || []).forEach((dt) => {
          const iso = normalizeIsoDate(dt);
          if (iso) dates.add(iso);
        });
        const cStart = normalizeIsoDate(cIdx.commencementDate);
        const cEnd = normalizeIsoDate(cIdx.latestDate);
        if (cStart) dates.add(cStart);
        if (cEnd) dates.add(cEnd);
        for (const dt of dates) {
          const entry = ensureEntry(dt, pileNo);
          entry.hasCloudIndexOnly = true;
          entry.overallDepth = cIdx.maxDepth || entry.overallDepth;
        }
      }

      const cmt = cmtRef?.piles?.[pileNo];
      if (cmt) {
        const commIso = normalizeIsoDate(cmt.commencementDate);
        if (commIso) {
          const entry = ensureEntry(commIso, pileNo);
          entry.cmtCommenced = true;
        }
        for (const seg of cmt.segments || []) {
          const segIso = normalizeIsoDate(seg.drivingDate);
          if (!segIso) continue;
          const entry = ensureEntry(segIso, pileNo);
          const lenText = seg.length != null ? `${seg.length}m` : '';
          entry.cmtSegments.push(`Sec ${seg.idx} ${seg.serial || ''}${lenText ? ` · ${lenText}` : ''}`.trim());
        }
      }

      const archived = cmtRef?.pcReference?.archivedByPile?.[pileNo];
      if (archived) {
        const archIso = normalizeIsoDate(archived.latestDate);
        if (archIso) {
          const entry = ensureEntry(archIso, pileNo);
          entry.archivedDepth = archived.latestDepth;
        }
      }
    }

    return map;
  }, [localPiles, cloudRecords, cloudIndex, cmtRef]);

  const recentDates = useMemo(() => {
    return Object.keys(byDateMap)
      .filter((dt) => /^\d{4}-\d{2}-\d{2}$/.test(dt))
      .sort((a, b) => b.localeCompare(a))
      .slice(0, 14)
      .map((dt) => ({
        date: dt,
        count: Object.keys(byDateMap[dt]).length,
      }));
  }, [byDateMap]);

  const dayEntries = useMemo(() => {
    const recMap = byDateMap[selectedDate] || {};
    return Object.values(recMap).sort((a, b) =>
      a.pileNo.localeCompare(b.pileNo, undefined, { numeric: true, sensitivity: 'base' }),
    );
  }, [byDateMap, selectedDate]);

  const buildDaySummaryText = () => {
    if (!dayEntries.length) return `${selectedDate} 暫無記錄`;
    const lines = [`Site 2 ${selectedDate} 打樁清單 共 ${dayEntries.length} 支`];
    for (const it of dayEntries) {
      const parts: string[] = [];
      if (it.hasCloudOrLocalDetail && it.minDepth != null && it.maxDepth != null) {
        const depthTxt =
          Math.abs(it.maxDepth - it.minDepth) < 0.01
            ? `${it.maxDepth.toFixed(1)}m`
            : `${it.minDepth.toFixed(1)}-${it.maxDepth.toFixed(1)}m`;
        parts.push(`${depthTxt} ${it.blows > 0 ? `${it.blows}錘` : it.hasVib ? '震樁' : ''}`.trim());
      } else if (it.overallDepth != null && it.overallDepth > 0) {
        parts.push(`雲端至 ${it.overallDepth.toFixed(1)}m`);
      }
      if (it.cmtSegments.length) {
        parts.push(`CMT ${it.cmtSegments.join('、')}`);
      } else if (it.cmtCommenced) {
        parts.push('CMT 開工');
      }
      if (it.archivedDepth != null) {
        parts.push(`PDF已歸檔 ${it.archivedDepth.toFixed(1)}m`);
      }
      if (it.setStage) {
        parts.push(it.setStage);
      }
      lines.push(`S2-${it.pileNo}${it.block ? ` ${it.block}` : ''} · ${parts.join(' / ')}`);
    }
    return lines.join('\n');
  };

  if (!open) return null;

  const cleanInputPile = query.trim().toUpperCase().replace(/^S2-/, '');

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/50 backdrop-blur-xs">
      <div
        className={`flex flex-col h-full w-full max-w-xl mx-auto ${
          isDark ? 'bg-slate-900 text-slate-100' : 'bg-[#F3F5F7] text-slate-900'
        }`}
      >
        {/* Top Bar with Mode Tabs */}
        <div
          className={`flex items-center justify-between px-4 py-3 border-b ${
            isDark ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-300'
          }`}
        >
          <div className="flex items-center gap-1.5 bg-slate-500/10 p-1 rounded-xl">
            <button
              onClick={() => setMode('search')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-extrabold transition-colors ${
                mode === 'search'
                  ? 'bg-blue-700 text-white shadow-xs'
                  : isDark
                    ? 'text-slate-300'
                    : 'text-slate-700'
              }`}
            >
              <Layers className="w-4 h-4" />
              <span>搜尋樁號</span>
            </button>
            <button
              onClick={() => setMode('date')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-extrabold transition-colors ${
                mode === 'date'
                  ? 'bg-blue-700 text-white shadow-xs'
                  : isDark
                    ? 'text-slate-300'
                    : 'text-slate-700'
              }`}
            >
              <Calendar className="w-4 h-4" />
              <span>按日子查樁</span>
            </button>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg border border-slate-400/40 active:scale-95"
            aria-label="關閉"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {mode === 'search' ? (
          <>
            <div className={`p-3 space-y-2.5 border-b ${isDark ? 'bg-slate-800/80 border-slate-700' : 'bg-white border-slate-300'}`}>
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="輸入樁號搜尋 如 AP567 / BP12..."
                  autoFocus
                  className={`w-full pl-9 pr-3 py-2.5 rounded-lg border text-base font-bold uppercase outline-none ${
                    isDark
                      ? 'bg-slate-900 border-slate-600 text-white focus:border-blue-400'
                      : 'bg-slate-50 border-slate-300 text-slate-900 focus:border-blue-600'
                  }`}
                />
              </div>

              <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                {(['ALL', 'SAVED', 'Block A', 'Block B', 'Podium'] as const).map((tab) => {
                  const active = blockFilter === tab;
                  const label = tab === 'ALL' ? '全部' : tab === 'SAVED' ? '已開檔 / 歸檔' : tab;
                  return (
                    <button
                      key={tab}
                      onClick={() => setBlockFilter(tab)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap border transition-colors ${
                        active
                          ? 'bg-blue-700 text-white border-blue-700'
                          : isDark
                            ? 'bg-slate-800 text-slate-300 border-slate-600'
                            : 'bg-slate-100 text-slate-700 border-slate-300'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {cleanInputPile && !cmtRef?.piles?.[cleanInputPile] && (
                <button
                  onClick={() => {
                    onSelectPile(cleanInputPile);
                    onClose();
                  }}
                  className="w-full py-2 px-3 rounded-lg bg-amber-600 text-white font-bold text-sm text-left flex items-center justify-between"
                >
                  <span>直接建立或載入自訂樁號：{cleanInputPile}</span>
                  <span>開啟</span>
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {items.map((it) => {
                const isCurrent = it.pileNo === currentPileNo;
                return (
                  <button
                    key={it.pileNo}
                    onClick={() => {
                      onSelectPile(it.pileNo);
                      onClose();
                    }}
                    className={`w-full text-left p-3 rounded-xl border transition-all active:scale-[0.99] ${
                      isCurrent
                        ? isDark
                          ? 'bg-blue-950/60 border-blue-500'
                          : 'bg-blue-50 border-blue-600 ring-1 ring-blue-600'
                        : isDark
                          ? 'bg-slate-800 border-slate-700'
                          : 'bg-white border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-base font-extrabold tabular-nums">S2-{it.pileNo}</span>
                        {it.block && (
                          <span
                            className={`px-2 py-0.5 rounded text-xs font-bold ${
                              isDark ? 'bg-slate-700 text-slate-200' : 'bg-slate-200 text-slate-800'
                            }`}
                          >
                            {it.block}
                          </span>
                        )}
                        {isCurrent && <Check className="w-4 h-4 text-blue-600" />}
                      </div>
                      <div className="flex items-center gap-1.5">
                        {it.hasSaved && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-bold bg-emerald-600 text-white">
                            <Cloud className="w-3 h-3" />
                            {it.cloudDepth != null && it.cloudDepth > 0 ? `${it.cloudDepth.toFixed(1)}m` : '已存'}
                          </span>
                        )}
                        {it.archivedDepth != null && (
                          <span className="px-2 py-0.5 rounded text-xs font-bold bg-indigo-600 text-white">
                            已歸檔 {it.archivedDepth.toFixed(1)}m
                          </span>
                        )}
                      </div>
                    </div>
                    <div className={`mt-1 text-xs flex flex-wrap gap-3 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                      <span>CMT 狀態：{it.status || '未有記錄'}</span>
                      {it.cmtDepth != null && <span>CMT 深度：{it.cmtDepth}m</span>}
                      {it.archivedDate && <span>歸檔開工：{it.archivedDate}</span>}
                    </div>
                  </button>
                );
              })}
              {!items.length && (
                <div className="text-center py-10 text-sm text-slate-500">
                  找不到符合條件嘅樁號，請直接輸入樁號建立新記錄
                </div>
              )}
            </div>
          </>
        ) : (
          <>
            {/* Date Picker Header */}
            <div className={`p-3 space-y-2.5 border-b ${isDark ? 'bg-slate-800/80 border-slate-700' : 'bg-white border-slate-300'}`}>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setSelectedDate((d) => shiftIsoDate(d, -1))}
                  className={`p-2.5 rounded-xl border active:scale-95 ${
                    isDark ? 'bg-slate-900 border-slate-600' : 'bg-slate-100 border-slate-300'
                  }`}
                  aria-label="前一日"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => {
                    if (e.target.value) setSelectedDate(e.target.value);
                  }}
                  className={`flex-1 h-11 px-3 rounded-xl border text-base font-extrabold text-center tabular-nums ${
                    isDark
                      ? 'bg-slate-900 border-slate-600 text-white'
                      : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
                <button
                  onClick={() => setSelectedDate((d) => shiftIsoDate(d, 1))}
                  className={`p-2.5 rounded-xl border active:scale-95 ${
                    isDark ? 'bg-slate-900 border-slate-600' : 'bg-slate-100 border-slate-300'
                  }`}
                  aria-label="後一日"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
                <button
                  onClick={() => setSelectedDate(todayIso)}
                  className="px-3 h-11 rounded-xl bg-blue-700 text-white text-sm font-bold whitespace-nowrap active:scale-95"
                >
                  今日
                </button>
              </div>

              {/* Recent active dates quick chips */}
              {recentDates.length > 0 && (
                <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                  {recentDates.map((rd) => {
                    const active = selectedDate === rd.date;
                    return (
                      <button
                        key={rd.date}
                        onClick={() => setSelectedDate(rd.date)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap border tabular-nums transition-colors ${
                          active
                            ? 'bg-blue-700 text-white border-blue-700'
                            : isDark
                              ? 'bg-slate-900 text-slate-300 border-slate-600'
                              : 'bg-slate-100 text-slate-700 border-slate-300'
                        }`}
                      >
                        {rd.date.slice(5)} · {rd.count}支
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex items-center justify-between text-sm pt-0.5">
                <span className={`font-bold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                  {selectedDate} 共做 {dayEntries.length} 支樁
                  {loadingCloudAll ? ' · 同步雲端中' : ''}
                </span>
                {dayEntries.length > 0 && (
                  <button
                    onClick={() => {
                      void navigator.clipboard.writeText(buildDaySummaryText());
                      setCopiedDayMsg(true);
                      window.setTimeout(() => setCopiedDayMsg(false), 2000);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-xs font-bold active:scale-95"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copiedDayMsg ? '已複製清單' : '複製當日進度'}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Day Results */}
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {dayEntries.map((it) => {
                const isCurrent = it.pileNo === currentPileNo;
                const depthRange =
                  it.minDepth != null && it.maxDepth != null
                    ? Math.abs(it.maxDepth - it.minDepth) < 0.01
                      ? `${it.maxDepth.toFixed(1)}m`
                      : `${it.minDepth.toFixed(1)}m – ${it.maxDepth.toFixed(1)}m`
                    : '';

                return (
                  <button
                    key={it.pileNo}
                    onClick={() => {
                      onSelectPile(it.pileNo);
                      onClose();
                    }}
                    className={`w-full text-left p-3.5 rounded-2xl border transition-all active:scale-[0.99] ${
                      isCurrent
                        ? isDark
                          ? 'bg-blue-950/60 border-blue-500'
                          : 'bg-blue-50 border-blue-600 ring-1 ring-blue-600'
                        : isDark
                          ? 'bg-slate-800 border-slate-700'
                          : 'bg-white border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-lg font-extrabold tabular-nums">S2-{it.pileNo}</span>
                        {it.block && (
                          <span
                            className={`px-2 py-0.5 rounded text-xs font-bold ${
                              isDark ? 'bg-slate-700 text-slate-200' : 'bg-slate-200 text-slate-800'
                            }`}
                          >
                            {it.block}
                          </span>
                        )}
                        {isCurrent && <Check className="w-4 h-4 text-blue-600" />}
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap justify-end">
                        {it.hasCloudOrLocalDetail && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-600 text-white tabular-nums">
                            <Cloud className="w-3.5 h-3.5" />
                            {depthRange || '已錄'} {it.blows > 0 ? `· ${it.blows} 錘` : it.hasVib ? '· 震樁' : ''}
                          </span>
                        )}
                        {!it.hasCloudOrLocalDetail && it.hasCloudIndexOnly && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-600 text-white">
                            <Cloud className="w-3.5 h-3.5" />
                            雲端記錄 {it.overallDepth ? `${it.overallDepth.toFixed(1)}m` : ''}
                          </span>
                        )}
                        {it.archivedDepth != null && (
                          <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-indigo-600 text-white">
                            已歸檔 {it.archivedDepth.toFixed(1)}m
                          </span>
                        )}
                      </div>
                    </div>

                    <div className={`mt-1.5 text-xs space-y-1 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                      {it.plants.length > 0 && (
                        <div>當日樁機：{it.plants.join('、')}</div>
                      )}
                      {it.cmtSegments.length > 0 && (
                        <div className="text-blue-600 font-bold">CMT 分段：{it.cmtSegments.join(' · ')}</div>
                      )}
                      {!it.cmtSegments.length && it.cmtCommenced && (
                        <div className="text-blue-600 font-bold">CMT 系統：該日開工</div>
                      )}
                      {it.setStage && (
                        <div className="text-amber-600 font-bold">收錘備忘：{it.setStage}</div>
                      )}
                    </div>
                  </button>
                );
              })}

              {!dayEntries.length && (
                <div className="text-center py-12 text-sm text-slate-500">
                  {selectedDate} 暫無數錘、CMT 分段或歸檔 PDF 記錄，可點選上方近期日期膠囊查看
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
