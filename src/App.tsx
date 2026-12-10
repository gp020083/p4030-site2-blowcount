import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudOff,
  Copy,
  FileText,
  Layers,
  Mic,
  MicOff,
  Minus,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  Sun,
  Volume2,
  VolumeX,
  Wrench,
} from 'pulsoicon-react';
import {
  ALL_DEPTHS,
  CloudPileIndexItem,
  CmtReferenceBundle,
  DROP_HEIGHTS,
  DepthRow,
  PileRecord,
  RowMode,
} from './types';
import {
  createBlankPileRecord,
  createEmptyRow,
  enrichRecordWithReference,
  getEffectiveDepthText,
  getNowDateAndTime,
  getRowStats,
  loadActivePileNo,
  loadAudioCooldown,
  loadAudioSensitivity,
  loadBeep,
  loadCmtCache,
  loadDirtyPiles,
  loadHideTime,
  loadLocalPiles,
  loadMachines,
  loadTheme,
  markPileDirty,
  removeDirtyPile,
  saveActivePileNo,
  saveAudioCooldown,
  saveAudioSensitivity,
  saveBeep,
  saveCmtCache,
  saveHideTime,
  saveLocalPile,
  saveMachines,
  saveTheme,
} from './utils/storage';
import { fetchCloudIndex, fetchCloudPile, fetchCmtReference, pushCloudPile } from './utils/sync';
import { useAudioCounter } from './hooks/useAudioCounter';
import {
  buildProgressText,
  buildTableText,
  downloadCsvBackup,
  downloadJsonBackup,
  exportFormH04Pdf,
} from './utils/exportTools';
import { PilePickerSheet } from './components/PilePickerSheet';
import { VibratorySheet } from './components/VibratorySheet';
import { ToolsSheet } from './components/ToolsSheet';

function playShortBeep() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.4, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
    osc.start();
    osc.stop(ctx.currentTime + 0.12);
  } catch {
    // Ignore
  }
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(loadTheme);
  const isDark = theme === 'dark';

  const [cmtRef, setCmtRef] = useState<CmtReferenceBundle | null>(loadCmtCache);
  const [localPiles, setLocalPiles] = useState<Record<string, PileRecord>>(loadLocalPiles);
  const [cloudIndex, setCloudIndex] = useState<Record<string, CloudPileIndexItem>>({});
  const [dirtyCount, setDirtyCount] = useState<number>(() => loadDirtyPiles().length);
  const [syncState, setSyncState] = useState<'idle' | 'syncing' | 'error' | 'offline'>(() =>
    navigator.onLine ? 'idle' : 'offline',
  );
  const [conflictRecord, setConflictRecord] = useState<PileRecord | null>(null);

  const [, setActivePileNo] = useState<string>(() => {
    const saved = loadActivePileNo();
    if (saved) return saved;
    const locals = Object.keys(loadLocalPiles());
    return locals[0] || 'AP1';
  });

  const [record, setRecord] = useState<PileRecord>(() => {
    const locals = loadLocalPiles();
    const cache = loadCmtCache();
    const initNo = loadActivePileNo() || Object.keys(locals)[0] || 'AP1';
    const cmt = cache?.piles?.[initNo] || null;
    const sum = cache?.pcReference?.summaryByPile?.[initNo] || null;
    if (locals[initNo]) return enrichRecordWithReference(locals[initNo], cmt, sum);
    return createBlankPileRecord(initNo, cmt, sum);
  });

  const [armedDepth, setArmedDepth] = useState<string | null>('0.5');
  const [showFullDepths, setShowFullDepths] = useState(false);
  const [sectionsExpanded, setSectionsExpanded] = useState(true);
  const [audioExpanded, setAudioExpanded] = useState(false);
  const [setMemoExpanded, setSetMemoExpanded] = useState(false);
  const [hideTime, setHideTime] = useState<boolean>(loadHideTime);
  const [beepEnabled, setBeepEnabled] = useState<boolean>(loadBeep);
  const [machines, setMachines] = useState<string[]>(loadMachines);

  const [sensitivity, setSensitivity] = useState<number>(loadAudioSensitivity);
  const [cooldownMs, setCooldownMs] = useState<number>(loadAudioCooldown);

  const updateSensitivity = useCallback((nextVal: number) => {
    const clamped = Math.max(1000, Math.min(10000, Math.round(nextVal)));
    setSensitivity(clamped);
    saveAudioSensitivity(clamped);
  }, []);

  const updateCooldownMs = useCallback((nextVal: number) => {
    const clamped = Math.max(150, Math.min(2000, Math.round(nextVal)));
    setCooldownMs(clamped);
    saveAudioCooldown(clamped);
  }, []);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerMode, setPickerMode] = useState<'search' | 'date'>('search');
  const [vibOpen, setVibOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState('');

  const syncTimerRef = useRef<number | null>(null);
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? '' : cur));
    }, 2600);
  }, []);

  useEffect(() => {
    document.body.classList.toggle('dark', isDark);
    saveTheme(theme);
  }, [isDark, theme]);

  // Flush dirty piles queue
  const flushDirtyQueue = useCallback(async () => {
    if (!navigator.onLine) {
      setSyncState('offline');
      return;
    }
    const dirtyList = loadDirtyPiles();
    if (!dirtyList.length) {
      setDirtyCount(0);
      setSyncState('idle');
      return;
    }
    setSyncState('syncing');
    const locals = loadLocalPiles();
    for (const pno of dirtyList) {
      const rec = locals[pno];
      if (!rec) {
        removeDirtyPile(pno);
        continue;
      }
      try {
        const res = await pushCloudPile(rec, false);
        if (res.conflict) {
          setConflictRecord(res.record);
          setSyncState('error');
          return;
        }
        removeDirtyPile(pno);
      } catch {
        setSyncState('error');
        setDirtyCount(loadDirtyPiles().length);
        return;
      }
    }
    setDirtyCount(loadDirtyPiles().length);
    setSyncState('idle');
    try {
      const idx = await fetchCloudIndex();
      setCloudIndex(idx);
    } catch {
      // Ignore index refresh failure
    }
  }, []);

  const refreshReferences = useCallback(async (silent = false) => {
    if (!navigator.onLine) {
      setSyncState('offline');
      return;
    }
    try {
      const [cmt, idx] = await Promise.all([fetchCmtReference(), fetchCloudIndex()]);
      setCmtRef(cmt);
      saveCmtCache(cmt);
      setCloudIndex(idx);
      const srcLabel = cmt.source === 'pc_snapshot' ? '系統快照' : '206.237.3.196 即時';
      if (!silent) showToast(`已更新${srcLabel}：${cmt.pilesCount} 支樁 · ${cmt.materialsCount} 條工字`);
    } catch {
      if (!silent) showToast('無法連線更新系統參考，將沿用本地快取');
    }
  }, [showToast]);

  // Initial load: CMT reference + Cloud index + flush offline queue
  useEffect(() => {
    void refreshReferences(true);
    void flushDirtyQueue();

    const onOnline = () => {
      setSyncState('idle');
      void flushDirtyQueue();
      void refreshReferences(true);
    };
    const onOffline = () => setSyncState('offline');
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [flushDirtyQueue, refreshReferences]);

  // Commit record mutation locally & schedule cloud sync
  const updateRecord = useCallback(
    (updater: (prev: PileRecord) => PileRecord) => {
      setRecord((prev) => {
        const next = { ...updater(prev), updatedAt: Date.now() };
        saveLocalPile(next);
        setLocalPiles((lp) => ({ ...lp, [next.pileNo]: next }));
        markPileDirty(next.pileNo);
        setDirtyCount(loadDirtyPiles().length);

        if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = window.setTimeout(() => {
          void flushDirtyQueue();
        }, 1400);

        return next;
      });
    },
    [flushDirtyQueue],
  );

  // Switch active pile: merge local + cloud + CMT + PC reference
  const handleSelectPile = useCallback(
    async (rawPileNo: string) => {
      const pileNo = rawPileNo.trim().toUpperCase().replace(/^S2-/, '');
      if (!pileNo) return;

      setActivePileNo(pileNo);
      saveActivePileNo(pileNo);
      setConflictRecord(null);

      const cmt = cmtRef?.piles?.[pileNo] || null;
      const sum = cmtRef?.pcReference?.summaryByPile?.[pileNo] || null;
      const locals = loadLocalPiles();
      let chosen = locals[pileNo]
        ? enrichRecordWithReference(locals[pileNo], cmt, sum)
        : createBlankPileRecord(pileNo, cmt, sum);

      setRecord(chosen);

      // Jump armed row to next unrecorded 0.5m depth
      const stats = getRowStats(chosen);
      const nextDepth = Math.min(66, Math.max(0.5, stats.maxDepth + 0.5)).toFixed(1);
      setArmedDepth(nextDepth);

      if (navigator.onLine) {
        try {
          const cloudRec = await fetchCloudPile(pileNo);
          if (cloudRec && (!locals[pileNo] || cloudRec.updatedAt > locals[pileNo].updatedAt)) {
            chosen = enrichRecordWithReference(cloudRec, cmt, sum);
            saveLocalPile(chosen);
            setLocalPiles((lp) => ({ ...lp, [pileNo]: chosen }));
            setRecord(chosen);
            const cStats = getRowStats(chosen);
            setArmedDepth(Math.min(66, Math.max(0.5, cStats.maxDepth + 0.5)).toFixed(1));
            showToast(`已由雲端載入 S2-${pileNo}`);
          }
        } catch {
          // Stay on local record
        }
      }
    },
    [cmtRef, showToast],
  );

  // Adjust blow count on a depth row
  const adjustRowBlows = useCallback(
    (depthStr: string, delta: number, explicitValue?: number) => {
      const { date, time } = getNowDateAndTime();
      updateRecord((prev) => {
        const rows = { ...prev.rows };
        const existing = rows[depthStr] || createEmptyRow(depthStr, machines[1] || machines[0] || 'PR06 / HH-05A', '0.5m');
        const nextBlows = Math.max(0, explicitValue !== undefined ? explicitValue : (existing.blows || 0) + delta);
        rows[depthStr] = {
          ...existing,
          mode: 'hammer',
          blows: nextBlows,
          date: nextBlows > 0 ? existing.date || date : '',
          time: nextBlows > 0 ? existing.time || time : '',
        };
        return {
          ...prev,
          commencementDate: prev.commencementDate || (nextBlows > 0 ? date : ''),
          rows,
        };
      });
    },
    [machines, updateRecord],
  );

  // Audio counter hook
  const handleAudioBlow = useCallback(
    (depth: string) => {
      adjustRowBlows(depth, 1);
      if (beepEnabled) playShortBeep();
    },
    [adjustRowBlows, beepEnabled],
  );

  const {
    isListening,
    currentPeak,
    statusText: audioStatusText,
    recentEvents,
    wakeLockActive,
    toggleListening,
    popLastEvent,
  } = useAudioCounter({
    armedDepth,
    sensitivity,
    cooldownMs,
    onBlowDetected: handleAudioBlow,
  });

  const handleUndoAudioBlow = () => {
    const evt = popLastEvent();
    if (!evt) return;
    adjustRowBlows(evt.depth, -1);
    const label = getEffectiveDepthText(record.rows[evt.depth], evt.depth);
    showToast(`已復原 ${label}m 誤觸 1 錘`);
  };

  // Update custom depth value (e.g. non-0.5m increments like 27.3m) on a slot
  const updateRowDepth = (slotKey: string, rawVal: string) => {
    const cleaned = rawVal.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
    updateRecord((prev) => {
      const rows = { ...prev.rows };
      const cur = rows[slotKey] || createEmptyRow(slotKey, machines[1] || machines[0] || 'PR06 / HH-05A', '0.5m');
      rows[slotKey] = { ...cur, depth: cleaned };
      return { ...prev, rows };
    });
  };

  const normalizeRowDepth = (slotKey: string) => {
    updateRecord((prev) => {
      const cur = prev.rows[slotKey];
      if (!cur) return prev;
      const trimmed = (cur.depth || '').trim().replace(/\.$/, '');
      const n = parseFloat(trimmed);
      const nextDepth = trimmed && Number.isFinite(n) && n > 0 ? trimmed : slotKey;
      if (nextDepth === cur.depth) return prev;
      return {
        ...prev,
        rows: {
          ...prev.rows,
          [slotKey]: { ...cur, depth: nextDepth },
        },
      };
    });
  };

  // Propagate plant or drop downward through consecutive hammer rows
  const updateRowField = (
    depthStr: string,
    field: 'plant' | 'drop' | 'date' | 'time' | 'mode',
    value: string,
    propagate = false,
  ) => {
    updateRecord((prev) => {
      const rows = { ...prev.rows };
      const cur = rows[depthStr] || createEmptyRow(depthStr, machines[1] || machines[0], '0.5m');
      rows[depthStr] = { ...cur, [field]: value } as DepthRow;

      if (propagate && (field === 'plant' || field === 'drop')) {
        const startIdx = ALL_DEPTHS.indexOf(depthStr);
        for (let i = startIdx + 1; i < ALL_DEPTHS.length; i++) {
          const d = ALL_DEPTHS[i];
          const target = rows[d] || createEmptyRow(d, cur.plant, cur.drop);
          if (target.mode === 'vibratory') break;
          rows[d] = { ...target, [field]: value };
        }
      }
      return { ...prev, rows };
    });
  };

  const applyVibratoryRange = (fromDepth: number, toDepth: number, plant: string, date: string, time: string) => {
    updateRecord((prev) => {
      const rows = { ...prev.rows };
      for (const d of ALL_DEPTHS) {
        const num = parseFloat(d);
        if (num >= fromDepth - 0.001 && num <= toDepth + 0.001) {
          const cur = rows[d] || createEmptyRow(d, plant, '0.1m');
          rows[d] = {
            ...cur,
            mode: 'vibratory' as RowMode,
            plant,
            drop: '-',
            blows: 0,
            date: cur.date || date,
            time: cur.time || time,
          };
        }
      }
      return {
        ...prev,
        commencementDate: prev.commencementDate || date,
        rows,
      };
    });
    const nextAfterVib = Math.min(66, toDepth + 0.5).toFixed(1);
    setArmedDepth(nextAfterVib);
    showToast(`已標記 ${fromDepth.toFixed(1)}-${toDepth.toFixed(1)}m 震樁區間`);
  };

  const handleAdvanceNextRow = () => {
    if (!armedDepth) {
      setArmedDepth('0.5');
      return;
    }
    const cur = parseFloat(armedDepth);
    if (cur >= 66) {
      showToast('已到達最大深度 66.0m');
      return;
    }
    const next = (cur + 0.5).toFixed(1);
    setArmedDepth(next);
    if (navigator.vibrate) navigator.vibrate(25);
    if (beepEnabled) playShortBeep();

    const el = rowRefs.current[next];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleThumbDelta = (delta: number) => {
    if (!armedDepth) {
      showToast('請先點選一個深度鎖定');
      return;
    }
    adjustRowBlows(armedDepth, delta);
    if (navigator.vibrate) navigator.vibrate(delta > 0 ? 18 : 35);
    if (beepEnabled && delta > 0) playShortBeep();
  };

  const handleSectionChange = (idx: number, field: 'serialNo' | 'length' | 'drivenDepth', value: string) => {
    updateRecord((prev) => {
      const sections = prev.sections.map((s) => {
        if (s.idx !== idx) return s;
        if (field === 'serialNo') {
          const upper = value.toUpperCase().trim();
          const mat = cmtRef?.materials?.[upper];
          return {
            ...s,
            serialNo: upper,
            length: mat?.length != null ? String(mat.length) : s.length,
          };
        }
        return { ...s, [field]: value };
      });
      return { ...prev, sections };
    });
  };

  const handleImportFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const txt = String(reader.result || '');
      if (file.name.endsWith('.json')) {
        try {
          const parsed = JSON.parse(txt) as PileRecord;
          if (parsed && parsed.pileNo) {
            updateRecord(() => ({ ...parsed, pileNo: record.pileNo }));
            showToast('已還原 JSON 備份');
          }
        } catch {
          showToast('JSON 格式錯誤');
        }
      } else {
        // Legacy CSV restore
        const lines = txt.split('\n').map((l) => l.trim()).filter(Boolean);
        const headerIdx = lines.findIndex((l) => l.startsWith('Depth,Mode') || l.startsWith('Date,Plant'));
        if (headerIdx === -1) {
          showToast('無法識別 CSV 欄位');
          return;
        }
        updateRecord((prev) => {
          const rows = { ...prev.rows };
          for (let i = headerIdx + 1; i < lines.length; i++) {
            const cols = lines[i].split(',').map((c) => c.replace(/^"|"$/g, '').trim());
            if (lines[headerIdx].startsWith('Depth,Mode') && cols.length >= 7) {
              const d = parseFloat(cols[0]).toFixed(1);
              if (!ALL_DEPTHS.includes(d)) continue;
              rows[d] = {
                depth: d,
                mode: (cols[1] as RowMode) || 'hammer',
                date: cols[2] || '',
                time: cols[3] || '',
                plant: cols[4] || machines[0],
                drop: cols[5] || '0.5m',
                blows: parseInt(cols[6], 10) || 0,
              };
            } else if (cols.length >= 5) {
              const d = parseFloat(cols[3].replace('m', '')).toFixed(1);
              if (!ALL_DEPTHS.includes(d)) continue;
              const dtParts = cols[0].split(/\s+/);
              rows[d] = {
                depth: d,
                mode: 'hammer',
                date: dtParts[0] || '',
                time: dtParts[1] || '',
                plant: cols[1] || machines[0],
                drop: cols[2] || '0.5m',
                blows: parseInt(cols[4], 10) || 0,
              };
            }
          }
          return { ...prev, rows };
        });
        showToast('已匯入 CSV 記錄');
      }
    };
    reader.readAsText(file);
  };

  const currentCmt = cmtRef?.piles?.[record.pileNo] || null;
  const currentSummary = cmtRef?.pcReference?.summaryByPile?.[record.pileNo] || null;
  const currentArchived = cmtRef?.pcReference?.archivedByPile?.[record.pileNo] || null;
  const currentDaily = cmtRef?.pcReference?.dailyActivePiles?.[record.pileNo] || null;

  const stats = useMemo(() => getRowStats(record), [record]);
  const totalSectionLength = useMemo(
    () => record.sections.reduce((acc, s) => acc + (parseFloat(s.length) || 0), 0),
    [record.sections],
  );

  const visibleDepths = useMemo(() => {
    if (showFullDepths) return ALL_DEPTHS;
    const targetMax = Math.max(24, stats.maxDepth + 6, armedDepth ? parseFloat(armedDepth) + 4 : 24);
    return ALL_DEPTHS.filter((d) => parseFloat(d) <= Math.min(66, targetMax));
  }, [showFullDepths, stats.maxDepth, armedDepth]);

  const glNum = parseFloat(record.groundLevel);
  const armedRow = armedDepth ? record.rows[armedDepth] : undefined;
  const armedBlows = armedRow?.blows || 0;
  const armedDepthLabel = armedDepth ? getEffectiveDepthText(armedRow, armedDepth) : '';

  const surfaceCls = isDark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-300 text-slate-900';
  const mutedCls = isDark ? 'text-slate-400' : 'text-slate-600';
  const inputCls = isDark
    ? 'bg-slate-800 border-slate-600 text-white focus:border-blue-400'
    : 'bg-slate-50 border-slate-300 text-slate-900 focus:border-blue-600';

  return (
    <div className={`min-h-screen pb-36 ${isDark ? 'bg-[#0B1120] text-slate-100' : 'bg-[#F3F5F7] text-slate-900'}`}>
      {/* Datalist for 2,171 CMT materials */}
      <datalist id="cmt-materials-list">
        {cmtRef?.materials &&
          Object.entries(cmtRef.materials).map(([sn, m]) => (
            <option key={sn} value={sn}>
              {m.length != null ? `${m.length}m` : ''} {m.status}
            </option>
          ))}
      </datalist>

      {/* Sticky Top Header */}
      <header
        className={`sticky top-0 z-30 border-b px-3 py-2 shadow-xs ${
          isDark ? 'bg-slate-900/95 border-slate-700' : 'bg-white/95 border-slate-300'
        } backdrop-blur-xs`}
      >
        <div className="max-w-2xl mx-auto space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <button
              onClick={() => {
                setPickerMode('search');
                setPickerOpen(true);
              }}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-700 text-white font-extrabold text-base whitespace-nowrap shrink-0 shadow-xs active:scale-95"
            >
              <Layers className="w-4 h-4 shrink-0" />
              <span className="tabular-nums">S2-{record.pileNo}</span>
              <ChevronDown className="w-4 h-4 opacity-80 shrink-0" />
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={() => {
                  void flushDirtyQueue();
                  void refreshReferences(false);
                }}
                className={`px-2.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1 whitespace-nowrap ${
                  syncState === 'offline' || syncState === 'error'
                    ? 'border-amber-500/50 text-amber-600 bg-amber-500/10'
                    : 'border-emerald-600/40 text-emerald-700 bg-emerald-500/10'
                }`}
                title="立即雙向同步"
              >
                {syncState === 'offline' ? (
                  <CloudOff className="w-4 h-4 shrink-0" />
                ) : syncState === 'syncing' ? (
                  <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <Cloud className="w-4 h-4 shrink-0" />
                )}
                <span className="tabular-nums">{dirtyCount > 0 ? `待傳 ${dirtyCount}` : '已同步'}</span>
              </button>

              <button
                onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
                className={`p-2 rounded-xl border ${surfaceCls}`}
                aria-label="切換日夜間模式"
              >
                {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-700" />}
              </button>

              <button
                onClick={() => setToolsOpen(true)}
                className={`p-2 rounded-xl border ${surfaceCls}`}
                aria-label="工具與匯出"
              >
                <Wrench className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className={`flex items-center justify-between text-xs font-bold px-0.5 ${mutedCls}`}>
            <span className="tabular-nums">
              總樁長 <strong className={isDark ? 'text-white' : 'text-slate-900'}>{totalSectionLength.toFixed(2)}m</strong>
            </span>
            <span className="tabular-nums">
              已錄深度 <strong className="text-blue-600">{stats.maxDepth.toFixed(1)}m</strong> · {stats.totalBlows} 錘
            </span>
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-3 pt-3 space-y-3">
        {/* Cloud conflict banner */}
        {conflictRecord && (
          <div className="p-3 rounded-xl border-2 border-amber-500 bg-amber-50 text-slate-900 space-y-2">
            <div className="flex items-center gap-2 font-bold text-sm text-amber-800">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>雲端有另一部裝置較新嘅 S2-{conflictRecord.pileNo} 記錄</span>
            </div>
            <div className="flex gap-2">
              <button
                onClick={async () => {
                  try {
                    await pushCloudPile(record, true);
                    removeDirtyPile(record.pileNo);
                    setDirtyCount(loadDirtyPiles().length);
                    setConflictRecord(null);
                    setSyncState('idle');
                    showToast('已強制用本機版本覆蓋雲端');
                  } catch {
                    showToast('覆蓋失敗，請稍後再試');
                  }
                }}
                className="flex-1 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold"
              >
                保留本機並覆蓋雲端
              </button>
              <button
                onClick={() => {
                  const merged = enrichRecordWithReference(conflictRecord, currentCmt, currentSummary);
                  saveLocalPile(merged);
                  removeDirtyPile(merged.pileNo);
                  setDirtyCount(loadDirtyPiles().length);
                  setRecord(merged);
                  setConflictRecord(null);
                  setSyncState('idle');
                  showToast('已載入雲端較新版');
                }}
                className="flex-1 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-bold"
              >
                載入雲端較新版
              </button>
            </div>
          </div>
        )}

        {/* Reference & Sections Card */}
        <section className={`rounded-2xl border p-3.5 ${surfaceCls}`}>
          <button
            onClick={() => setSectionsExpanded((x) => !x)}
            className="w-full flex items-center justify-between text-left"
          >
            <div>
              <div className="font-extrabold text-base flex items-center gap-2">
                <span>{record.block || 'Site 2'} · {record.pileSize}</span>
                {currentSummary?.zone && (
                  <span className="px-2 py-0.5 rounded bg-blue-600/15 text-blue-700 text-xs font-bold">
                    {currentSummary.zone}
                  </span>
                )}
              </div>
              <div className={`text-sm mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 ${mutedCls}`}>
                <span>GL {record.groundLevel || '-'} mPD</span>
                <span>COL {record.cutOffLevel || '-'} mPD</span>
                {currentCmt?.asBuiltPreBoreDepth != null && (
                  <span>預鑽 {currentCmt.asBuiltPreBoreDepth}m</span>
                )}
                {currentArchived && (
                  <span className="text-indigo-600 font-bold">
                    已歸檔PDF {currentArchived.latestDepth.toFixed(1)}m · {currentArchived.latestDate}
                  </span>
                )}
              </div>
              {currentDaily && (
                <div className={`text-xs mt-1 font-semibold ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                  Daily 紀錄：機台 {currentDaily.machine || '-'} · {currentDaily.date || '-'} ·{' '}
                  {currentDaily.fromDepth ?? '-'}-{currentDaily.toDepth ?? '-'}m
                </div>
              )}
            </div>
            {sectionsExpanded ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
          </button>

          {sectionsExpanded && (
            <div className="mt-3 pt-3 border-t border-slate-400/25 space-y-3.5">
              {/* Jump to continuation depth helper */}
              {(currentArchived || (currentCmt?.currentDrivingDepth ?? 0) > 0) && (
                <div
                  className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm ${
                    isDark ? 'bg-indigo-950/50 text-indigo-200' : 'bg-indigo-50 text-indigo-900'
                  }`}
                >
                  <div>
                    <span className="font-bold">接續參考：</span>
                    <span>
                      CMT 深度 {currentCmt?.currentDrivingDepth ?? '-'}m
                      {currentArchived ? ` · 已歸檔至 ${currentArchived.latestDepth.toFixed(1)}m` : ''}
                    </span>
                  </div>
                  <button
                    onClick={() => {
                      const baseD = Math.max(
                        currentArchived?.latestDepth ?? 0,
                        currentCmt?.currentDrivingDepth ?? 0,
                        stats.maxDepth,
                      );
                      const target = Math.min(66, Math.max(0.5, baseD + 0.5)).toFixed(1);
                      setArmedDepth(target);
                      window.setTimeout(() => {
                        rowRefs.current[target]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      }, 80);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-sm font-bold whitespace-nowrap"
                  >
                    跳至接續深度
                  </button>
                </div>
              )}

              {/* GL / COL / Pile Size / Dates */}
              <div className="grid grid-cols-[1fr_1fr_1.15fr] gap-2">
                <div>
                  <label className={`block text-xs font-bold mb-1 ${mutedCls}`}>Ground Level mPD</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={record.groundLevel}
                    onChange={(e) => updateRecord((p) => ({ ...p, groundLevel: e.target.value }))}
                    placeholder="+28.28"
                    className={`w-full px-2 py-2 rounded-lg border text-sm font-bold tabular-nums ${inputCls}`}
                  />
                </div>
                <div>
                  <label className={`block text-xs font-bold mb-1 ${mutedCls}`}>Cut-off Level mPD</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={record.cutOffLevel}
                    onChange={(e) => updateRecord((p) => ({ ...p, cutOffLevel: e.target.value }))}
                    placeholder="+26.075"
                    className={`w-full px-2 py-2 rounded-lg border text-sm font-bold tabular-nums ${inputCls}`}
                  />
                </div>
                <div>
                  <label className={`block text-xs font-bold mb-1 ${mutedCls}`}>樁身規格</label>
                  <select
                    value={record.pileSize}
                    onChange={(e) => updateRecord((p) => ({ ...p, pileSize: e.target.value }))}
                    className={`w-full px-1.5 py-2 rounded-lg border text-sm font-bold ${inputCls}`}
                  >
                    <option value="305x305x223kg/m">223kg/m</option>
                    <option value="305x305x180kg/m">180kg/m</option>
                  </select>
                </div>
              </div>

              {/* 6 Sections */}
              <div className="space-y-2">
                <div className={`grid grid-cols-12 gap-2 text-xs font-bold px-1 ${mutedCls}`}>
                  <div className="col-span-2">節數</div>
                  <div className="col-span-4">工字 Serial No.</div>
                  <div className="col-span-3">長度 m</div>
                  <div className="col-span-3">打入深度 m</div>
                </div>
                {record.sections.map((sec) => {
                  const hasCmtDiff =
                    sec.cmtSerialNo && sec.serialNo && sec.serialNo !== sec.cmtSerialNo;
                  const drivenNum = parseFloat(sec.drivenDepth);
                  const mpdPreview =
                    Number.isFinite(glNum) && Number.isFinite(drivenNum)
                      ? (glNum - drivenNum).toFixed(2)
                      : null;

                  return (
                    <div key={sec.idx} className="grid grid-cols-12 gap-2 items-center">
                      <div className="col-span-2 text-sm font-extrabold">
                        Sec {sec.idx}
                        {hasCmtDiff && (
                          <span className="block text-[10px] text-amber-600 font-bold">與系統不同</span>
                        )}
                      </div>
                      <div className="col-span-4">
                        <input
                          type="text"
                          list="cmt-materials-list"
                          value={sec.serialNo}
                          onChange={(e) => handleSectionChange(sec.idx, 'serialNo', e.target.value)}
                          placeholder="如 B0086"
                          className={`w-full px-2.5 py-2 rounded-lg border text-sm font-bold uppercase ${inputCls}`}
                        />
                      </div>
                      <div className="col-span-3">
                        <input
                          type="number"
                          step="0.01"
                          value={sec.length}
                          onChange={(e) => handleSectionChange(sec.idx, 'length', e.target.value)}
                          placeholder="12.07"
                          className={`w-full px-2.5 py-2 rounded-lg border text-sm font-bold tabular-nums ${inputCls}`}
                        />
                      </div>
                      <div className="col-span-3">
                        <input
                          type="number"
                          step="0.1"
                          value={sec.drivenDepth}
                          onChange={(e) => handleSectionChange(sec.idx, 'drivenDepth', e.target.value)}
                          placeholder={mpdPreview ? `${mpdPreview}` : '11.5'}
                          className={`w-full px-2.5 py-2 rounded-lg border text-sm font-bold tabular-nums ${inputCls}`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Audio Auto-Counter Panel (NO Camera Mode) */}
        <section className={`rounded-2xl border p-3.5 space-y-2.5 ${isDark ? 'bg-slate-900 border-slate-700' : 'bg-slate-900 border-slate-800 text-slate-100'}`}>
          <div className="flex items-center justify-between gap-2">
            <button
              onClick={toggleListening}
              className={`flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-extrabold text-sm transition-all active:scale-95 ${
                isListening
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'bg-blue-600 text-white'
              }`}
            >
              {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              <span>{isListening ? '停止收音計數' : '開始聲音數錘'}</span>
            </button>

            <button
              onClick={() => setAudioExpanded((x) => !x)}
              className="flex items-center gap-1 px-3 py-2.5 rounded-xl bg-slate-800 text-slate-200 border border-slate-700 text-xs font-bold shrink-0"
              aria-label="展開收音設定"
            >
              <span>收音設定</span>
              {audioExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>

          <div>
            <div className="relative h-3 bg-slate-800 rounded-full overflow-hidden border border-slate-700">
              <div
                className={`h-full transition-[width] duration-75 ${
                  currentPeak > sensitivity ? 'bg-red-500' : 'bg-emerald-400'
                }`}
                style={{ width: `${Math.min(100, (currentPeak / 10000) * 100)}%` }}
              />
              {/* Red threshold marker */}
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-amber-300 z-10"
                style={{ left: `${Math.min(100, (sensitivity / 10000) * 100)}%` }}
              />
            </div>
            <div className="flex justify-between gap-2 text-xs text-slate-300 mt-1.5 tabular-nums">
              <span className="truncate">{audioStatusText}</span>
              <span className="shrink-0">峰值 {currentPeak} / 門檻 {sensitivity}</span>
            </div>
          </div>

          {audioExpanded && (
            <div className="mt-3 pt-3 border-t border-slate-700 space-y-3 text-xs">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-slate-200 font-bold">觸發靈敏度 起點 1000</label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1000}
                    max={10000}
                    step={50}
                    value={sensitivity}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v)) setSensitivity(v);
                    }}
                    onBlur={() => updateSensitivity(sensitivity)}
                    className="w-20 px-2 py-1 rounded-lg bg-slate-800 border border-slate-600 text-white text-right font-extrabold tabular-nums"
                  />
                </div>
                <input
                  type="range"
                  min={1000}
                  max={10000}
                  step={50}
                  value={Math.max(1000, Math.min(10000, sensitivity))}
                  onChange={(e) => updateSensitivity(Number(e.target.value))}
                  className="audio-range"
                />
                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateSensitivity(sensitivity - 500)}
                    className="py-2 rounded-lg bg-slate-800 border border-slate-600 text-slate-200 font-bold active:scale-95"
                  >
                    -500
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSensitivity(sensitivity - 100)}
                    className="py-2 rounded-lg bg-slate-800 border border-slate-600 text-slate-200 font-bold active:scale-95"
                  >
                    -100
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSensitivity(sensitivity + 100)}
                    className="py-2 rounded-lg bg-slate-800 border border-slate-600 text-slate-200 font-bold active:scale-95"
                  >
                    +100
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSensitivity(sensitivity + 500)}
                    className="py-2 rounded-lg bg-slate-800 border border-slate-600 text-slate-200 font-bold active:scale-95"
                  >
                    +500
                  </button>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {[1000, 1500, 2500, 4000, 6000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => updateSensitivity(preset)}
                      className={`py-1.5 rounded-lg font-bold tabular-nums border ${
                        sensitivity === preset
                          ? 'bg-blue-600 border-blue-400 text-white'
                          : 'bg-slate-800/80 border-slate-700 text-slate-300'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-slate-200 font-bold">冷卻間隔 ms</label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={150}
                    max={2000}
                    step={50}
                    value={cooldownMs}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v)) setCooldownMs(v);
                    }}
                    onBlur={() => updateCooldownMs(cooldownMs)}
                    className="w-20 px-2 py-1 rounded-lg bg-slate-800 border border-slate-600 text-white text-right font-extrabold tabular-nums"
                  />
                </div>
                <input
                  type="range"
                  min={150}
                  max={2000}
                  step={50}
                  value={Math.max(150, Math.min(2000, cooldownMs))}
                  onChange={(e) => updateCooldownMs(Number(e.target.value))}
                  className="audio-range"
                />
                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateCooldownMs(cooldownMs - 100)}
                    className="py-2 rounded-lg bg-slate-800 border border-slate-600 text-slate-200 font-bold active:scale-95"
                  >
                    -100
                  </button>
                  <button
                    type="button"
                    onClick={() => updateCooldownMs(cooldownMs - 50)}
                    className="py-2 rounded-lg bg-slate-800 border border-slate-600 text-slate-200 font-bold active:scale-95"
                  >
                    -50
                  </button>
                  <button
                    type="button"
                    onClick={() => updateCooldownMs(cooldownMs + 50)}
                    className="py-2 rounded-lg bg-slate-800 border border-slate-600 text-slate-200 font-bold active:scale-95"
                  >
                    +50
                  </button>
                  <button
                    type="button"
                    onClick={() => updateCooldownMs(cooldownMs + 100)}
                    className="py-2 rounded-lg bg-slate-800 border border-slate-600 text-slate-200 font-bold active:scale-95"
                  >
                    +100
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-slate-400">
                  螢幕防休眠：{wakeLockActive ? '已啟用' : '待機'}
                </span>
                <button
                  onClick={handleUndoAudioBlow}
                  disabled={!recentEvents.length}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 disabled:opacity-40 text-white font-bold text-xs flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>復原上一錘</span>
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Quick Actions Bar */}
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => {
              setPickerMode('date');
              setPickerOpen(true);
            }}
            className="py-3 px-3 rounded-xl bg-sky-700 text-white font-bold text-sm flex items-center justify-center gap-1.5 active:scale-95"
          >
            <Calendar className="w-4 h-4" />
            <span>按日查樁</span>
          </button>
          <button
            onClick={() => setVibOpen(true)}
            className="py-3 px-3 rounded-xl bg-indigo-700 text-white font-bold text-sm flex items-center justify-center gap-1.5 active:scale-95"
          >
            <Wrench className="w-4 h-4" />
            <span>標記震樁區間</span>
          </button>
          <button
            onClick={() => {
              const txt = buildProgressText(record);
              void navigator.clipboard.writeText(txt);
              showToast('已複製 WhatsApp 進度');
            }}
            className="py-3 px-3 rounded-xl bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-1.5 active:scale-95"
          >
            <Copy className="w-4 h-4" />
            <span>複製進度</span>
          </button>
          <button
            onClick={async () => {
              const name = await exportFormH04Pdf(record);
              showToast(`已匯出 ${name}`);
            }}
            className="py-3 px-3 rounded-xl bg-blue-700 text-white font-bold text-sm flex items-center justify-center gap-1.5 active:scale-95"
          >
            <FileText className="w-4 h-4" />
            <span>H04 PDF</span>
          </button>
        </div>

        {/* Utility Sub-bar */}
        <div className="flex items-center justify-between px-1 text-sm">
          <span className={`font-bold ${mutedCls}`}>
            每格 0.5m 錘數記錄 · 共 {stats.totalBlows} 錘
          </span>
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                const next = !hideTime;
                setHideTime(next);
                saveHideTime(next);
              }}
              className="font-bold text-blue-600"
            >
              {hideTime ? '顯示時間' : '隱藏時間'}
            </button>
            <button
              onClick={() => {
                const next = !beepEnabled;
                setBeepEnabled(next);
                saveBeep(next);
              }}
              className={`inline-flex items-center gap-1 font-bold ${mutedCls}`}
            >
              {beepEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              <span>{beepEnabled ? '提示音開' : '靜音'}</span>
            </button>
          </div>
        </div>

        {/* Mobile Stacked Big-Cell Blow Count Rows */}
        <div className="space-y-2.5">
          {visibleDepths.map((d) => {
            const row = record.rows[d] || createEmptyRow(d, machines[1] || machines[0] || 'PR06 / HH-05A', '0.5m');
            const isArmed = armedDepth === d;
            const isVib = row.mode === 'vibratory';
            const isCustomDepth = Boolean(row.depth.trim() && row.depth.trim() !== d);

            return (
              <div
                key={d}
                ref={(el) => {
                  rowRefs.current[d] = el;
                }}
                onClick={() => setArmedDepth(d)}
                className={`rounded-2xl border px-3.5 py-3 space-y-2.5 transition-all ${
                  isArmed
                    ? isDark
                      ? 'bg-amber-950/40 border-amber-500 ring-2 ring-amber-500'
                      : 'bg-amber-50 border-amber-500 ring-2 ring-amber-500'
                    : isVib
                      ? isDark
                        ? 'bg-indigo-950/35 border-indigo-700'
                        : 'bg-indigo-50/80 border-indigo-300'
                      : surfaceCls
                }`}
              >
                {/* Row 1: Editable Depth (m) + Status + Big Blow Count Box */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label={`深度 ${d}m`}
                        value={row.depth}
                        onFocus={() => setArmedDepth(d)}
                        onChange={(e) => updateRowDepth(d, e.target.value)}
                        onBlur={() => normalizeRowDepth(d)}
                        className={`w-20 h-11 text-center rounded-xl border-2 text-xl font-extrabold tabular-nums ${
                          isCustomDepth
                            ? 'border-blue-500 text-blue-600 bg-white'
                            : isArmed
                              ? 'border-amber-500 bg-white text-red-600'
                              : inputCls
                        }`}
                      />
                      <span className={`text-lg font-extrabold ${isArmed ? 'text-red-600' : ''}`}>m</span>
                    </div>

                    <div className="flex flex-col leading-tight">
                      <span className={`text-sm font-extrabold ${isArmed ? 'text-amber-600' : isVib ? 'text-indigo-600' : mutedCls}`}>
                        {isArmed ? '鎖定中' : isVib ? '震樁' : '打擊'}
                      </span>
                      {isCustomDepth && (
                        <button
                          type="button"
                          onClick={() => updateRowDepth(d, d)}
                          className="text-left text-xs font-bold text-blue-600 underline"
                        >
                          原 {d}m · 還原
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Right blow count input */}
                  <div className="shrink-0 flex items-center justify-end" onClick={(e) => e.stopPropagation()}>
                    {isVib ? (
                      <span className="px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-base font-extrabold">
                        VIB
                      </span>
                    ) : (
                      <input
                        type="number"
                        inputMode="numeric"
                        value={row.blows}
                        onFocus={() => setArmedDepth(d)}
                        onChange={(e) => {
                          const v = parseInt(e.target.value, 10);
                          adjustRowBlows(d, 0, Number.isFinite(v) ? v : 0);
                        }}
                        className={`w-28 h-12 text-center rounded-xl border-2 text-2xl font-extrabold tabular-nums ${
                          isArmed
                            ? 'border-red-500 bg-white text-slate-900'
                            : inputCls
                        }`}
                      />
                    )}
                  </div>
                </div>

                {/* Row 2: Full-width Plant + Drop Height (never squeezed or clipped) */}
                <div className="space-y-2" onClick={(e) => e.stopPropagation()}>
                  {isVib ? (
                    <div className="flex items-center justify-between gap-2 px-1 py-1">
                      <span className="text-sm font-bold text-indigo-700 truncate">
                        {row.plant} · By Vibratory Hammer
                      </span>
                      <button
                        onClick={() => updateRowField(d, 'mode', 'hammer', false)}
                        className="text-xs font-bold px-3 py-1.5 rounded-lg bg-indigo-600/15 text-indigo-700 shrink-0"
                      >
                        轉回錘擊
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <select
                        value={row.plant}
                        onChange={(e) => updateRowField(d, 'plant', e.target.value, true)}
                        className={`flex-1 min-w-0 h-11 px-3 rounded-xl border text-base font-bold ${inputCls}`}
                      >
                        {!machines.includes(row.plant) && <option value={row.plant}>{row.plant}</option>}
                        {machines.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                      <select
                        value={row.drop}
                        onChange={(e) => updateRowField(d, 'drop', e.target.value, true)}
                        className={`w-24 shrink-0 h-11 px-2.5 rounded-xl border text-base font-bold tabular-nums ${inputCls}`}
                      >
                        {DROP_HEIGHTS.map((dh) => (
                          <option key={dh} value={dh}>
                            {dh}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Row 3: Full-width Date & Time */}
                  <div className="flex items-center gap-2">
                    <input
                      type="date"
                      value={row.date}
                      onChange={(e) => updateRowField(d, 'date', e.target.value)}
                      className={`flex-1 min-w-0 h-10 px-3 rounded-xl border text-sm font-bold ${inputCls}`}
                    />
                    {!hideTime && (
                      <input
                        type="time"
                        value={row.time}
                        onChange={(e) => updateRowField(d, 'time', e.target.value)}
                        className={`w-32 shrink-0 h-10 px-2.5 rounded-xl border text-sm font-bold ${inputCls}`}
                      />
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {!showFullDepths && (
          <button
            onClick={() => setShowFullDepths(true)}
            className={`w-full py-2.5 rounded-xl border font-bold text-xs ${surfaceCls}`}
          >
            展開全部深度至 66.0m
          </button>
        )}

        {/* Collapsible Set Memo Card */}
        <section className={`rounded-2xl border p-3 ${surfaceCls}`}>
          <button
            onClick={() => setSetMemoExpanded((x) => !x)}
            className="w-full flex items-center justify-between text-left"
          >
            <div>
              <div className="font-extrabold text-sm">接樁 / 收錘 Set 備忘卡</div>
              <div className={`text-xs ${mutedCls}`}>
                {record.setMemo.stage
                  ? `${record.setMemo.stage} · 10 錘 ${record.setMemo.set10Blows || '-'}mm`
                  : '記錄 Pre-Final Set / Final Set 數據同步回電腦參考'}
              </div>
            </div>
            {setMemoExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {setMemoExpanded && (
            <div className="mt-3 pt-3 border-t border-slate-400/25 grid grid-cols-2 gap-2 text-xs">
              <div className="col-span-2">
                <label className={`block text-[11px] font-bold mb-1 ${mutedCls}`}>階段</label>
                <select
                  value={record.setMemo.stage}
                  onChange={(e) =>
                    updateRecord((p) => ({
                      ...p,
                      setMemo: { ...p.setMemo, stage: e.target.value as '' | 'Pre-Final Set' | 'Final Set' },
                    }))
                  }
                  className={`w-full px-2.5 py-2 rounded-lg border font-bold ${inputCls}`}
                >
                  <option value="">未進行收錘</option>
                  <option value="Pre-Final Set">Pre-Final Set</option>
                  <option value="Final Set">Final Set</option>
                </select>
              </div>
              <div>
                <label className={`block text-[11px] font-bold mb-1 ${mutedCls}`}>日期</label>
                <input
                  type="date"
                  value={record.setMemo.date}
                  onChange={(e) =>
                    updateRecord((p) => ({ ...p, setMemo: { ...p.setMemo, date: e.target.value } }))
                  }
                  className={`w-full px-2 py-1.5 rounded-lg border font-bold ${inputCls}`}
                />
              </div>
              <div>
                <label className={`block text-[11px] font-bold mb-1 ${mutedCls}`}>落距 m</label>
                <input
                  type="text"
                  value={record.setMemo.dropHeight}
                  onChange={(e) =>
                    updateRecord((p) => ({ ...p, setMemo: { ...p.setMemo, dropHeight: e.target.value } }))
                  }
                  placeholder="如 1.4"
                  className={`w-full px-2 py-1.5 rounded-lg border font-bold ${inputCls}`}
                />
              </div>
              <div>
                <label className={`block text-[11px] font-bold mb-1 ${mutedCls}`}>Cp+Cq mm</label>
                <input
                  type="text"
                  value={record.setMemo.cpCq}
                  onChange={(e) =>
                    updateRecord((p) => ({ ...p, setMemo: { ...p.setMemo, cpCq: e.target.value } }))
                  }
                  placeholder="如 28"
                  className={`w-full px-2 py-1.5 rounded-lg border font-bold ${inputCls}`}
                />
              </div>
              <div>
                <label className={`block text-[11px] font-bold mb-1 ${mutedCls}`}>10 錘下沉量 mm</label>
                <input
                  type="text"
                  value={record.setMemo.set10Blows}
                  onChange={(e) =>
                    updateRecord((p) => ({ ...p, setMemo: { ...p.setMemo, set10Blows: e.target.value } }))
                  }
                  placeholder="如 12"
                  className={`w-full px-2 py-1.5 rounded-lg border font-bold ${inputCls}`}
                />
              </div>
              <div className="col-span-2">
                <label className={`block text-[11px] font-bold mb-1 ${mutedCls}`}>備註</label>
                <input
                  type="text"
                  value={record.setMemo.remarks}
                  onChange={(e) =>
                    updateRecord((p) => ({ ...p, setMemo: { ...p.setMemo, remarks: e.target.value } }))
                  }
                  placeholder="接樁 / 垂直度 / 收錘備註"
                  className={`w-full px-2 py-1.5 rounded-lg border font-bold ${inputCls}`}
                />
              </div>
            </div>
          )}
        </section>
      </main>

      {/* Fixed Bottom Single-Hand Thumb Control Bar */}
      <footer className="fixed bottom-0 left-0 right-0 z-40 bg-slate-900 border-t-2 border-blue-600 px-2.5 pt-2 pb-safe shadow-2xl">
        <div className="max-w-2xl mx-auto flex items-center gap-1.5">
          <div className="w-20 shrink-0 text-white">
            <div className="text-[11px] text-slate-400 font-bold">鎖定深度</div>
            <div className="text-lg font-extrabold text-amber-400 tabular-nums leading-tight truncate">
              {armedDepthLabel ? `${armedDepthLabel}m` : '未選'}
            </div>
            <div className="text-xs font-bold text-emerald-400 tabular-nums">{armedBlows} 錘</div>
          </div>

          <button
            onClick={() => handleThumbDelta(-1)}
            className="w-12 shrink-0 h-14 rounded-xl bg-red-600 text-white font-extrabold text-lg flex items-center justify-center active:scale-95 shadow-sm"
            aria-label="減1錘"
          >
            <Minus className="w-5 h-5" />
          </button>

          <button
            onClick={() => handleThumbDelta(1)}
            className="flex-1 min-w-0 h-14 rounded-xl bg-emerald-600 text-white font-extrabold text-2xl flex items-center justify-center gap-1 active:scale-95 shadow-md"
          >
            <Plus className="w-6 h-6 shrink-0" />
            <span>1</span>
          </button>

          <button
            onClick={() => handleThumbDelta(5)}
            className="w-12 shrink-0 h-14 rounded-xl bg-emerald-700 text-white font-extrabold text-lg flex items-center justify-center active:scale-95 shadow-sm"
          >
            +5
          </button>

          <button
            onClick={handleAdvanceNextRow}
            className="px-2.5 shrink-0 h-14 rounded-xl bg-blue-600 text-white font-extrabold text-xs flex flex-col items-center justify-center leading-tight whitespace-nowrap active:scale-95 shadow-sm"
          >
            <span>下一格</span>
            <span>+0.5m</span>
          </button>
        </div>
      </footer>

      {/* Toast */}
      {toastMsg && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-slate-900/95 text-white text-xs font-bold shadow-lg border border-slate-700 whitespace-nowrap">
          {toastMsg}
        </div>
      )}

      {/* Sheets */}
      <PilePickerSheet
        open={pickerOpen}
        initialMode={pickerMode}
        onClose={() => setPickerOpen(false)}
        currentPileNo={record.pileNo}
        cmtRef={cmtRef}
        localPiles={localPiles}
        cloudIndex={cloudIndex}
        onSelectPile={(p) => void handleSelectPile(p)}
        isDark={isDark}
      />

      <VibratorySheet
        open={vibOpen}
        onClose={() => setVibOpen(false)}
        machines={machines}
        onApply={applyVibratoryRange}
        isDark={isDark}
      />

      <ToolsSheet
        open={toolsOpen}
        onClose={() => setToolsOpen(false)}
        machines={machines}
        onSaveMachines={(next) => {
          setMachines(next);
          saveMachines(next);
          showToast('已更新樁機清單');
        }}
        onExportPdf={async () => {
          const name = await exportFormH04Pdf(record);
          showToast(`已匯出 ${name}`);
        }}
        onCopyProgress={() => {
          void navigator.clipboard.writeText(buildProgressText(record));
          showToast('已複製 WhatsApp 進度');
        }}
        onCopyTable={() => {
          void navigator.clipboard.writeText(buildTableText(record, hideTime));
          showToast('已複製純文字表格');
        }}
        onExportJson={() => {
          downloadJsonBackup(record);
          showToast('已下載 JSON 備份');
        }}
        onExportCsv={() => {
          downloadCsvBackup(record);
          showToast('已下載 CSV');
        }}
        onImportFile={handleImportFile}
        onClearCurrentRows={() => {
          if (window.confirm(`確定清空 S2-${record.pileNo} 所有深度錘數？`)) {
            updateRecord((p) => ({ ...p, rows: {}, commencementDate: '', completionDate: '' }));
            showToast('已清空目前樁號錘數');
          }
        }}
        isDark={isDark}
      />
    </div>
  );
}
