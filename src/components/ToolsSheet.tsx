import React, { useRef, useState } from 'react';
import { Copy, Download, FileText, Plus, RotateCcw, Trash2, Upload, X } from 'pulsoicon-react';
import { DEFAULT_MACHINES } from '../types';

interface ToolsSheetProps {
  open: boolean;
  onClose: () => void;
  machines: string[];
  onSaveMachines: (next: string[]) => void;
  onExportPdf: () => void;
  onCopyProgress: () => void;
  onCopyTable: () => void;
  onExportJson: () => void;
  onExportCsv: () => void;
  onImportFile: (file: File) => void;
  onClearCurrentRows: () => void;
  isDark: boolean;
}

export const ToolsSheet: React.FC<ToolsSheetProps> = ({
  open,
  onClose,
  machines,
  onSaveMachines,
  onExportPdf,
  onCopyProgress,
  onCopyTable,
  onExportJson,
  onExportCsv,
  onImportFile,
  onClearCurrentRows,
  isDark,
}) => {
  const [newMachine, setNewMachine] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const addMachine = () => {
    const clean = newMachine.trim();
    if (!clean || machines.includes(clean)) return;
    onSaveMachines([...machines, clean]);
    setNewMachine('');
  };

  const removeMachine = (m: string) => {
    if (machines.length <= 1) return;
    onSaveMachines(machines.filter((x) => x !== m));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-3">
      <div
        className={`w-full max-w-md max-h-[85vh] overflow-y-auto rounded-2xl border p-4 space-y-4 shadow-xl ${
          isDark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-300 text-slate-900'
        }`}
      >
        <div className="flex items-center justify-between">
          <span className="font-bold text-base">匯出、備份與 Site 2 樁機設定</span>
          <button onClick={onClose} className="p-1.5 rounded-lg border border-slate-400/40">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => {
              onExportPdf();
              onClose();
            }}
            className="col-span-2 py-3 px-3 rounded-xl bg-blue-700 text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-95"
          >
            <FileText className="w-4 h-4" />
            <span>匯出建榮 FORM H04 A4 PDF</span>
          </button>
          <button
            onClick={() => {
              onCopyProgress();
              onClose();
            }}
            className="py-2.5 px-3 rounded-xl bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 active:scale-95"
          >
            <Copy className="w-4 h-4" />
            <span>複製 WhatsApp 進度</span>
          </button>
          <button
            onClick={() => {
              onCopyTable();
              onClose();
            }}
            className="py-2.5 px-3 rounded-xl bg-sky-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 active:scale-95"
          >
            <Copy className="w-4 h-4" />
            <span>複製純文字表格</span>
          </button>
          <button
            onClick={() => {
              onExportJson();
              onClose();
            }}
            className={`py-2.5 px-3 rounded-xl border font-bold text-xs flex items-center justify-center gap-1.5 ${
              isDark ? 'border-slate-600 bg-slate-800' : 'border-slate-300 bg-slate-50'
            }`}
          >
            <Download className="w-4 h-4" />
            <span>下載 JSON 備份</span>
          </button>
          <button
            onClick={() => {
              onExportCsv();
              onClose();
            }}
            className={`py-2.5 px-3 rounded-xl border font-bold text-xs flex items-center justify-center gap-1.5 ${
              isDark ? 'border-slate-600 bg-slate-800' : 'border-slate-300 bg-slate-50'
            }`}
          >
            <Download className="w-4 h-4" />
            <span>下載 CSV</span>
          </button>
          <button
            onClick={() => fileRef.current?.click()}
            className={`col-span-2 py-2.5 px-3 rounded-xl border font-bold text-xs flex items-center justify-center gap-1.5 ${
              isDark ? 'border-slate-600 bg-slate-800' : 'border-slate-300 bg-slate-50'
            }`}
          >
            <Upload className="w-4 h-4" />
            <span>還原 JSON 或舊版 CSV 備份</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                onImportFile(f);
                onClose();
              }
              e.target.value = '';
            }}
          />
        </div>

        <div className="border-t pt-3 border-slate-400/30 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold">Site 2 樁機型號管理</span>
            <button
              onClick={() => onSaveMachines(DEFAULT_MACHINES)}
              className="text-xs text-blue-600 font-bold flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" />
              <span>重設預設</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {machines.map((m) => (
              <span
                key={m}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold border ${
                  isDark ? 'bg-slate-800 border-slate-600' : 'bg-slate-100 border-slate-300'
                }`}
              >
                <span>{m}</span>
                {machines.length > 1 && (
                  <button onClick={() => removeMachine(m)} className="text-red-500">
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </span>
            ))}
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={newMachine}
              onChange={(e) => setNewMachine(e.target.value)}
              placeholder="新增機號 如 PR08 HH-07"
              className={`flex-1 px-3 py-2 rounded-lg border text-xs font-bold ${
                isDark ? 'bg-slate-800 border-slate-600' : 'bg-slate-50 border-slate-300'
              }`}
            />
            <button
              onClick={addMachine}
              className="px-3 py-2 rounded-lg bg-blue-700 text-white text-xs font-bold flex items-center gap-1"
            >
              <Plus className="w-4 h-4" />
              <span>加入</span>
            </button>
          </div>
        </div>

        <div className="border-t pt-3 border-slate-400/30">
          <button
            onClick={() => {
              onClearCurrentRows();
              onClose();
            }}
            className="w-full py-2.5 rounded-xl bg-red-600/10 text-red-600 border border-red-600/30 font-bold text-xs flex items-center justify-center gap-1.5"
          >
            <Trash2 className="w-4 h-4" />
            <span>清空目前樁號所有深度錘數</span>
          </button>
        </div>
      </div>
    </div>
  );
};
