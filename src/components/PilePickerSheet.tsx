import React, { useMemo, useState } from 'react';
import { Search, X, Check, Cloud, Layers } from 'pulsoicon-react';
import { CloudPileIndexItem, CmtReferenceBundle, PileRecord } from '../types';

interface PilePickerSheetProps {
  open: boolean;
  onClose: () => void;
  currentPileNo: string;
  cmtRef: CmtReferenceBundle | null;
  localPiles: Record<string, PileRecord>;
  cloudIndex: Record<string, CloudPileIndexItem>;
  onSelectPile: (pileNo: string) => void;
  isDark: boolean;
}

export const PilePickerSheet: React.FC<PilePickerSheetProps> = ({
  open,
  onClose,
  currentPileNo,
  cmtRef,
  localPiles,
  cloudIndex,
  onSelectPile,
  isDark,
}) => {
  const [query, setQuery] = useState('');
  const [blockFilter, setBlockFilter] = useState<'ALL' | 'Block A' | 'Block B' | 'Podium' | 'SAVED'>('ALL');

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

  if (!open) return null;

  const cleanInputPile = query.trim().toUpperCase().replace(/^S2-/, '');

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/50 backdrop-blur-xs">
      <div
        className={`flex flex-col h-full w-full max-w-xl mx-auto ${
          isDark ? 'bg-slate-900 text-slate-100' : 'bg-[#F3F5F7] text-slate-900'
        }`}
      >
        <div
          className={`flex items-center justify-between px-4 py-3 border-b ${
            isDark ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-300'
          }`}
        >
          <div className="flex items-center gap-2 font-bold text-base">
            <Layers className="w-5 h-5 text-blue-600" />
            <span>揀選 Site 2 樁號</span>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg border border-slate-400/40 active:scale-95"
            aria-label="關閉"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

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
                        className={`px-2 py-0.5 rounded text-[11px] font-bold ${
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
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-600 text-white">
                        <Cloud className="w-3 h-3" />
                        {it.cloudDepth != null && it.cloudDepth > 0 ? `${it.cloudDepth.toFixed(1)}m` : '已存'}
                      </span>
                    )}
                    {it.archivedDepth != null && (
                      <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-indigo-600 text-white">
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
      </div>
    </div>
  );
};
