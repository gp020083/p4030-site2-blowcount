import { jsPDF } from 'jspdf';
import { ALL_DEPTHS, DepthRow, PileRecord } from '../types';
import { getEffectiveDepthNum, getEffectiveDepthText, getRowStats } from './storage';

function getSortedActiveRows(record: PileRecord): Array<{ slotKey: string; row: DepthRow; depthText: string; depthNum: number }> {
  return Object.entries(record.rows || {})
    .filter(([, r]) => Boolean(r && (r.blows > 0 || r.mode === 'vibratory' || r.mode === 'prebore' || r.date)))
    .map(([slotKey, row]) => {
      const depthText = getEffectiveDepthText(row, slotKey);
      return {
        slotKey,
        row,
        depthText,
        depthNum: getEffectiveDepthNum(row, slotKey),
      };
    })
    .sort((a, b) => a.depthNum - b.depthNum);
}

function formatDmy(iso: string): string {
  if (!iso) return '';
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return iso;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

function formatDm(iso: string): string {
  if (!iso) return '';
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return iso;
  return `${m[3]}/${m[2]}`;
}

function formatSignedMpd(val: string): string {
  if (!val) return '';
  const n = parseFloat(val);
  if (!Number.isFinite(n)) return val;
  return `${n >= 0 ? '+' : ''}${n.toFixed(2).replace(/\.?0+$/, (m) => (m === '.00' ? '.00' : m))}`;
}

export function buildStandardPdfFilename(record: PileRecord): string {
  const stats = getRowStats(record);
  const baseDate = stats.earliestDate || record.commencementDate || new Date().toISOString().slice(0, 10);
  const dotDate = baseDate.replace(/-/g, '.');
  const depthTag = stats.maxDepth > 0 ? stats.maxDepth.toFixed(1) : '0.0';
  return `S2-${record.pileNo} Blow Count [${dotDate}][${depthTag}m].pdf`;
}

async function renderKinWingHeaderDataUrl(): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = 1100;
  canvas.height = 170;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject();
      img.src = '/kin-wing-logo.png';
    });
    const ratio = img.width / img.height;
    const targetH = 120;
    const targetW = targetH * ratio;
    ctx.drawImage(img, 10, 20, targetW, targetH);
    const textX = 24 + targetW;
    ctx.fillStyle = '#1E293B';
    ctx.font = 'bold 42px "Microsoft JhengHei", "PingFang HK", "Noto Sans TC", sans-serif';
    ctx.fillText('建榮工程有限公司', textX, 74);
    ctx.font = 'bold 28px Arial, Helvetica, sans-serif';
    ctx.fillText('KIN WING ENGINEERING CO., LTD.', textX, 118);
  } catch {
    ctx.fillStyle = '#1E293B';
    ctx.font = 'bold 42px "Microsoft JhengHei", "PingFang HK", sans-serif';
    ctx.fillText('建榮工程有限公司', 12, 74);
    ctx.font = 'bold 28px Arial, Helvetica, sans-serif';
    ctx.fillText('KIN WING ENGINEERING CO., LTD.', 12, 118);
  }

  return canvas.toDataURL('image/png');
}

export async function exportFormH04Pdf(record: PileRecord): Promise<string> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const stats = getRowStats(record);

  // Header Logo
  const headerImg = await renderKinWingHeaderDataUrl();
  if (headerImg) {
    doc.addImage(headerImg, 'PNG', 12, 7, 74, 11.5);
  }

  // Title
  doc.setFont('times', 'bold');
  doc.setFontSize(14);
  doc.text('BLOW COUNT RECORD', 105, 25, { align: 'center' });
  doc.setLineWidth(0.45);
  doc.line(76, 26.2, 134, 26.2);

  // Meta Info Block
  doc.setFont('times', 'normal');
  doc.setFontSize(8.2);
  const leftX = 14;
  const leftValX = 36;
  const rightX = 96;
  const rightValX = 124;

  const metaRowsLeft = [
    ['Project No. :', record.projectNo || '20240200'],
    ['BD Ref. :', record.bdRef || 'N/A'],
    ['Pile No. :', `S2-${record.pileNo}`],
    ['Pile Size :', record.pileSize || '305x305x223kg/m'],
  ];

  const todayDmy = formatDmy(stats.latestDate || stats.earliestDate || new Date().toISOString().slice(0, 10));
  const glNum = parseFloat(record.groundLevel);
  const glText = Number.isFinite(glNum) ? `${glNum >= 0 ? '+' : ''}${glNum.toFixed(2)} mPD` : 'mPD';
  const colNum = parseFloat(record.cutOffLevel);
  const colText = Number.isFinite(colNum)
    ? `${colNum >= 0 ? '+' : ''}${record.cutOffLevel} mPD`
    : 'mPD';

  let yMeta = 31.5;
  for (let i = 0; i < 4; i++) {
    doc.text(metaRowsLeft[i][0], leftX, yMeta);
    doc.text(metaRowsLeft[i][1], leftValX, yMeta);
    doc.line(leftValX, yMeta + 0.8, 86, yMeta + 0.8);
    yMeta += 4.6;
  }

  // Right Meta
  doc.text('Contract Title :', rightX, 31.5);
  doc.text('Design and Construction of Public Housing Developments at', rightValX, 31.5);
  doc.text('Cheung Muk Tau Site 1 and 2, Ma On Shan', rightValX, 35.1);
  doc.line(rightValX, 35.9, 198, 35.9);

  doc.text('Date :', rightX, 39.7);
  doc.text(todayDmy, rightValX, 39.7);
  doc.line(rightValX, 40.5, 198, 40.5);

  doc.text('Ground Level :', rightX, 44.3);
  doc.text(glText, rightValX, 44.3);
  doc.line(rightValX, 45.1, 198, 45.1);

  doc.text('Cut-off Level :', rightX, 48.9);
  doc.text(colText, rightValX, 48.9);
  doc.line(rightValX, 49.7, 198, 49.7);

  // Main Table Geometry
  const tableTop = 53;
  const headerH = 8;
  const rowH = 5.05;
  const totalRows = 44;
  const tableH = headerH + totalRows * rowH;

  // 3 depth blocks + 1 right summary panel
  // Widths: Block = [8.5, 13.5, 9.5, 9.5] = 41mm each * 3 = 123mm; Right Panel = 59mm; Total = 182mm (x=15..197)
  const blockX = [15, 56, 97];
  const subW = [8.5, 13.5, 9.5, 9.5];
  const rightPanelX = 138;
  const rightPanelW = 59;

  doc.setLineWidth(0.35);
  doc.rect(15, tableTop, 182, tableH);

  // Block vertical lines
  for (let b = 0; b < 3; b++) {
    let cx = blockX[b];
    for (let s = 0; s < 4; s++) {
      cx += subW[s];
      doc.line(cx, tableTop, cx, tableTop + tableH);
    }
  }

  // Header row line & labels
  doc.line(15, tableTop + headerH, rightPanelX, tableTop + headerH);
  doc.setFont('times', 'bold');
  doc.setFontSize(6.4);
  for (let b = 0; b < 3; b++) {
    const bx = blockX[b];
    doc.text('Depth', bx + subW[0] / 2, tableTop + 3.2, { align: 'center' });
    doc.text('(m)', bx + subW[0] / 2, tableTop + 6.4, { align: 'center' });

    doc.text('Hammer', bx + subW[0] + subW[1] / 2, tableTop + 3.2, { align: 'center' });
    doc.text('Type', bx + subW[0] + subW[1] / 2, tableTop + 6.4, { align: 'center' });

    doc.text('Drop', bx + subW[0] + subW[1] + subW[2] / 2, tableTop + 3.2, { align: 'center' });
    doc.text('Height', bx + subW[0] + subW[1] + subW[2] / 2, tableTop + 6.4, { align: 'center' });

    doc.text('No. of', bx + subW[0] + subW[1] + subW[2] + subW[3] / 2, tableTop + 3.2, { align: 'center' });
    doc.text('Blows', bx + subW[0] + subW[1] + subW[2] + subW[3] / 2, tableTop + 6.4, { align: 'center' });
  }

  // Horizontal grid lines for 3 blocks
  doc.setFont('times', 'normal');
  doc.setFontSize(6.8);

  const getRow = (idx: number): DepthRow | undefined => record.rows[ALL_DEPTHS[idx]];

  // Precompute vibratory spans per block
  for (let b = 0; b < 3; b++) {
    const bx = blockX[b];
    const startIdx = b * 44;

    // Draw rows and horizontal borders (skip border inside vibratory merged region for cols 2-4)
    let vibRanges: Array<{ start: number; end: number; plant: string }> = [];
    let curVib: { start: number; end: number; plant: string } | null = null;
    for (let r = 0; r < 44; r++) {
      const rowData = getRow(startIdx + r);
      const isVib = rowData?.mode === 'vibratory';
      if (isVib) {
        if (!curVib) curVib = { start: r, end: r, plant: rowData.plant || 'EX05' };
        else curVib.end = r;
      } else if (curVib) {
        vibRanges.push(curVib);
        curVib = null;
      }
    }
    if (curVib) vibRanges.push(curVib);

    const isInsideVib = (r: number) => vibRanges.some((v) => r >= v.start && r < v.end);

    for (let r = 0; r < 44; r++) {
      const ry = tableTop + headerH + r * rowH;
      const defaultDepth = ALL_DEPTHS[startIdx + r];
      const rowData = getRow(startIdx + r);
      const depthStr = getEffectiveDepthText(rowData, defaultDepth);
      const isCustomDepth = Boolean(rowData?.depth?.trim() && rowData.depth.trim() !== defaultDepth);
      const prevData = r > 0 ? getRow(startIdx + r - 1) : undefined;

      // Depth text
      doc.setFont('times', isCustomDepth ? 'bold' : 'normal');
      doc.setFontSize(6.8);
      doc.text(depthStr, bx + subW[0] / 2, ry + 3.5, { align: 'center' });
      doc.setFont('times', 'normal');

      // Date change marker on left margin (for block 0) or compact note
      if (rowData?.date && (!prevData || prevData.date !== rowData.date)) {
        const dm = formatDm(rowData.date);
        if (b === 0) {
          doc.setFontSize(6.2);
          doc.text(dm, 13.5, ry + 3.5, { align: 'right' });
        }
      }

      if (rowData && rowData.mode === 'hammer' && (rowData.blows > 0 || rowData.date)) {
        const samePlantAsPrev =
          prevData && prevData.mode === 'hammer' && prevData.plant === rowData.plant && prevData.date === rowData.date && (prevData.blows > 0 || prevData.date);
        const sameDropAsPrev =
          prevData && prevData.mode === 'hammer' && prevData.drop === rowData.drop && (prevData.blows > 0 || prevData.date);

        doc.setFontSize(5.5);
        if (!samePlantAsPrev && rowData.plant) {
          const shortPlant = rowData.plant.replace(' - 16T', '');
          doc.text(shortPlant.slice(0, 11), bx + subW[0] + subW[1] / 2, ry + 3.4, { align: 'center' });
        }
        doc.setFontSize(6.4);
        if (!sameDropAsPrev && rowData.drop) {
          doc.text(rowData.drop.replace('m', ''), bx + subW[0] + subW[1] + subW[2] / 2, ry + 3.5, { align: 'center' });
        }
        if (rowData.blows > 0) {
          doc.setFont('times', 'bold');
          doc.setFontSize(7.2);
          doc.text(String(rowData.blows), bx + subW[0] + subW[1] + subW[2] + subW[3] / 2, ry + 3.5, { align: 'center' });
          doc.setFont('times', 'normal');
        }
      }

      // Draw row bottom border
      if (r < 43) {
        const nextY = ry + rowH;
        doc.setLineWidth(0.18);
        doc.line(bx, nextY, bx + subW[0], nextY);
        if (!isInsideVib(r)) {
          doc.line(bx + subW[0], nextY, bx + 41, nextY);
        }
      }
    }

    // Draw vibratory block labels
    for (const v of vibRanges) {
      const topY = tableTop + headerH + v.start * rowH;
      const spanH = (v.end - v.start + 1) * rowH;
      doc.setFillColor(245, 248, 255);
      doc.rect(bx + subW[0] + 0.2, topY + 0.2, subW[1] + subW[2] + subW[3] - 0.4, spanH - 0.4, 'F');
      doc.setFont('times', 'bold');
      doc.setFontSize(6.5);
      doc.text(v.plant || 'EX05', bx + subW[0] + subW[1] / 2, topY + 3.6, { align: 'center' });

      const midY = topY + spanH / 2;
      const cx = bx + subW[0] + subW[1] + subW[2] + subW[3] / 2;
      doc.setFont('times', 'italic');
      doc.setFontSize(6.8);
      if (spanH >= 16) {
        doc.text('By', cx - 4, midY - 5, { align: 'center' });
        doc.text('Vibratory', cx - 4, midY, { align: 'center' });
        doc.text('Hammer', cx - 4, midY + 5, { align: 'center' });
      } else {
        doc.text('Vibratory', cx - 4, midY + 1, { align: 'center' });
      }
      doc.setFont('times', 'normal');
    }
  }

  // Right Summary Panel
  doc.setLineWidth(0.25);
  let py = tableTop + 8;
  doc.setFont('times', 'normal');
  doc.setFontSize(7.5);
  const commDmy = formatDmy(stats.earliestDate || record.commencementDate);
  const compDmy = formatDmy(record.completionDate || '');

  doc.text('Driving Commencement Date :', rightPanelX + 2, py);
  doc.text(commDmy, rightPanelX + 38, py);
  doc.line(rightPanelX + 37, py + 0.8, rightPanelX + rightPanelW - 2, py + 0.8);

  py += 8;
  doc.text('Driving Completion Date :', rightPanelX + 2, py);
  doc.text(compDmy, rightPanelX + 35, py);
  doc.line(rightPanelX + 34, py + 0.8, rightPanelX + rightPanelW - 2, py + 0.8);

  py += 4;
  doc.line(rightPanelX, py, rightPanelX + rightPanelW, py);

  // Sections 1-6
  const secBoxH = 26;
  for (let i = 0; i < 6; i++) {
    const sec = record.sections[i];
    const boxTop = py + i * secBoxH;
    if (i > 0) {
      doc.line(rightPanelX, boxTop, rightPanelX + rightPanelW, boxTop);
    }

    const lenText = sec?.length ? `${parseFloat(sec.length).toFixed(2)} m` : '';
    const snText = sec?.serialNo || '';
    const drivenNum = sec?.drivenDepth ? parseFloat(sec.drivenDepth) : NaN;
    const drivenText = Number.isFinite(drivenNum) ? `${drivenNum.toFixed(2)} m` : 'm';

    let mpdText = 'mPD';
    if (Number.isFinite(glNum) && Number.isFinite(drivenNum)) {
      const mpd = glNum - drivenNum;
      mpdText = `${formatSignedMpd(String(mpd))} mPD`;
    }

    doc.setFontSize(7.8);
    if (lenText) {
      doc.text(lenText, rightPanelX + 34, boxTop + 6, { align: 'center' });
    }
    doc.text(`Section ${i + 1}`, rightPanelX + 12, boxTop + 12);
    doc.text('(', rightPanelX + 25, boxTop + 12);
    if (snText) {
      doc.setFont('times', 'bold');
      doc.text(snText, rightPanelX + 38, boxTop + 12, { align: 'center' });
      doc.setFont('times', 'normal');
    }
    doc.text(')', rightPanelX + 51, boxTop + 12);
    doc.line(rightPanelX + 27, boxTop + 12.8, rightPanelX + 50, boxTop + 12.8);

    doc.text('(', rightPanelX + 10, boxTop + 20);
    doc.text(`${drivenText}  /  ${mpdText}`, rightPanelX + 31, boxTop + 20, { align: 'center' });
    doc.text(')', rightPanelX + 52, boxTop + 20);
    doc.line(rightPanelX + 12, boxTop + 20.8, rightPanelX + 51, boxTop + 20.8);
  }

  // Footer
  doc.setFontSize(7.5);
  doc.text('FORM H04 (2016)', 15, tableTop + tableH + 5);

  const fileName = buildStandardPdfFilename(record);
  doc.save(fileName);
  return fileName;
}

export function buildProgressText(record: PileRecord): string {
  const activeItems = getSortedActiveRows(record);
  if (!activeItems.length) {
    return `S2-${record.pileNo}\n暫無打樁記錄`;
  }

  const sessions: Array<{
    day: string;
    startTime: string;
    endTime: string;
    startDepth: number;
    endDepth: number;
    plant: string;
    blows: number;
  }> = [];

  for (const item of activeItems) {
    const r = item.row;
    const day = r.date || '未填日期';
    const dNum = item.depthNum;
    const last = sessions[sessions.length - 1];
    if (!last || last.day !== day || last.plant !== r.plant) {
      sessions.push({
        day,
        startTime: r.time || '',
        endTime: r.time || '',
        startDepth: dNum,
        endDepth: dNum,
        plant: r.plant,
        blows: r.blows || 0,
      });
    } else {
      if (r.time) last.endTime = r.time;
      last.endDepth = dNum;
      last.blows += r.blows || 0;
    }
  }

  let out = `S2-${record.pileNo} ${record.block ? `[${record.block}]` : ''}\n`;
  let prevEnd = 0;
  for (const s of sessions) {
    const span = Math.max(0, s.endDepth - prevEnd).toFixed(1);
    const timePart = s.startTime ? ` ${s.startTime}-${s.endTime || s.startTime}` : '';
    const blowsPart = s.blows > 0 ? ` · ${s.blows} 錘` : ' · 震樁';
    out += `${s.day}${timePart} [${s.plant}] ${prevEnd.toFixed(1)}-${s.endDepth.toFixed(1)}m 共${span}m${blowsPart}\n`;
    prevEnd = s.endDepth;
  }
  return out.trim();
}

export function buildTableText(record: PileRecord, hideTime: boolean): string {
  const totalLen = record.sections.reduce((acc, s) => acc + (parseFloat(s.length) || 0), 0);
  let out = `Pile No.: S2-${record.pileNo}\n`;
  if (record.groundLevel || record.cutOffLevel) {
    out += `GL: ${record.groundLevel || '-'} mPD  |  COL: ${record.cutOffLevel || '-'} mPD\n`;
  }
  for (const s of record.sections) {
    if (s.serialNo || s.length) {
      out += `Sec ${s.idx}: ${s.serialNo || '-'}  ${s.length || '-'}m\n`;
    }
  }
  out += `Total Length: ${totalLen.toFixed(2)}m\n\n`;
  out += 'Date        Plant              Drop   Depth   Blows\n';
  out += '----------------------------------------------------\n';

  let count = 0;
  const activeItems = getSortedActiveRows(record);
  for (const item of activeItems) {
    const r = item.row;
    const dt = hideTime ? r.date : `${r.date} ${r.time}`.trim();
    const blowsLabel = r.mode === 'vibratory' ? 'VIB' : String(r.blows);
    out += `${dt.padEnd(16)} ${r.plant.padEnd(18)} ${r.drop.padEnd(6)} ${(item.depthText + 'm').padEnd(7)} ${blowsLabel}\n`;
    count++;
  }
  if (!count) out += '暫無數據\n';
  return out;
}

export function downloadJsonBackup(record: PileRecord): void {
  const blob = new Blob([JSON.stringify(record, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `S2-${record.pileNo}_backup.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadCsvBackup(record: PileRecord): void {
  const lines = ['Depth,Mode,Date,Time,Plant,Drop,Blows'];
  for (const item of getSortedActiveRows(record)) {
    const r = item.row;
    lines.push([item.depthText, r.mode, r.date, r.time, `"${r.plant}"`, r.drop, String(r.blows)].join(','));
  }
  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `S2-${record.pileNo}_blowcount.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
