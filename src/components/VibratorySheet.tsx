import React, { useState } from 'react';
import { X, Wrench } from 'pulsoicon-react';
import { getNowDateAndTime } from '../utils/storage';

interface VibratorySheetProps {
  open: boolean;
  onClose: () => void;
  machines: string[];
  onApply: (fromDepth: number, toDepth: number, plant: string, date: string, time: string) => void;
  isDark: boolean;
}

export const VibratorySheet: React.FC<VibratorySheetProps> = ({
  open,
  onClose,
  machines,
  onApply,
  isDark,
}) => {
  const now = getNowDateAndTime();
  const [fromDepth, setFromDepth] = useState('0.5');
  const [toDepth, setToDepth] = useState('11.5');
  const [plant, setPlant] = useState(machines.includes('EX05') ? 'EX05' : machines[0] || 'EX05');
  const [date, setDate] = useState(now.date);
  const [time, setTime] = useState(now.time);

  if (!open) return null;

  const handleConfirm = () => {
    const f = parseFloat(fromDepth);
    const t = parseFloat(toDepth);
    if (!Number.isFinite(f) || !Number.isFinite(t) || f < 0.5 || t > 66 || f > t) return;
    onApply(f, t, plant, date, time);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-3">
      <div
        className={`w-full max-w-md rounded-2xl border p-4 space-y-3 shadow-xl ${
          isDark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-300 text-slate-900'
        }`}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-base">
            <Wrench className="w-5 h-5 text-blue-600" />
            <span>一鍵標記震樁 / 預鑽插樁區間</span>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg border border-slate-400/40">
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
          將會把指定深度範圍內所有 0.5m 格標記為 By Vibratory Hammer，並於 FORM H04 表格自動合併顯示。
        </p>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold mb-1">起始深度 m</label>
            <input
              type="number"
              step="0.5"
              min="0.5"
              max="66"
              value={fromDepth}
              onChange={(e) => setFromDepth(e.target.value)}
              className={`w-full px-3 py-2 rounded-lg border font-bold tabular-nums ${
                isDark ? 'bg-slate-800 border-slate-600' : 'bg-slate-50 border-slate-300'
              }`}
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">結束深度 m</label>
            <input
              type="number"
              step="0.5"
              min="0.5"
              max="66"
              value={toDepth}
              onChange={(e) => setToDepth(e.target.value)}
              className={`w-full px-3 py-2 rounded-lg border font-bold tabular-nums ${
                isDark ? 'bg-slate-800 border-slate-600' : 'bg-slate-50 border-slate-300'
              }`}
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="col-span-1">
            <label className="block text-xs font-bold mb-1">樁機型號</label>
            <select
              value={plant}
              onChange={(e) => setPlant(e.target.value)}
              className={`w-full px-2 py-2 rounded-lg border text-xs font-bold ${
                isDark ? 'bg-slate-800 border-slate-600' : 'bg-slate-50 border-slate-300'
              }`}
            >
              {machines.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">日期</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={`w-full px-2 py-2 rounded-lg border text-xs font-bold ${
                isDark ? 'bg-slate-800 border-slate-600' : 'bg-slate-50 border-slate-300'
              }`}
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">時間</label>
            <input
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className={`w-full px-2 py-2 rounded-lg border text-xs font-bold ${
                isDark ? 'bg-slate-800 border-slate-600' : 'bg-slate-50 border-slate-300'
              }`}
            />
          </div>
        </div>

        <div className="flex gap-2 pt-1">
          <button
            onClick={onClose}
            className={`flex-1 py-2.5 rounded-xl font-bold text-sm border ${
              isDark ? 'border-slate-600 text-slate-300' : 'border-slate-300 text-slate-700'
            }`}
          >
            取消
          </button>
          <button
            onClick={handleConfirm}
            className="flex-1 py-2.5 rounded-xl font-bold text-sm bg-blue-700 text-white active:scale-95"
          >
            套用震樁區間
          </button>
        </div>
      </div>
    </div>
  );
};
