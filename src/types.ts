export type RowMode = 'hammer' | 'vibratory' | 'prebore';

export interface SectionEntry {
  idx: number;
  serialNo: string;
  length: string;
  drivenDepth: string;
  fromCmt?: boolean;
  cmtSerialNo?: string;
  cmtLength?: number | null;
}

export interface DepthRow {
  depth: string;
  blows: number;
  plant: string;
  drop: string;
  date: string;
  time: string;
  mode: RowMode;
}

export interface SetMemo {
  stage: '' | 'Pre-Final Set' | 'Final Set';
  date: string;
  time: string;
  hammerWeight: string;
  dropHeight: string;
  cpCq: string;
  set10Blows: string;
  grossLength: string;
  embeddedLength: string;
  remarks: string;
}

export interface PileRecord {
  pileNo: string;
  block: string;
  pileSize: string;
  projectNo: string;
  bdRef: string;
  groundLevel: string;
  cutOffLevel: string;
  commencementDate: string;
  completionDate: string;
  sections: SectionEntry[];
  rows: Record<string, DepthRow>;
  setMemo: SetMemo;
  updatedAt: number;
  deviceLabel?: string;
}

export interface CmtSegment {
  idx: number;
  serial: string;
  length: number | null;
  drivingDate: string;
}

export interface CmtPileRef {
  pileNo: string;
  block: string;
  status: string;
  preBoringRequired: string;
  asBuiltPreBoreDepth: number | null;
  currentDrivingDepth: number | null;
  asBuiltPileLength: number | null;
  commencementDate: string;
  segments: CmtSegment[];
}

export interface CmtMaterialRef {
  length: number | null;
  status: string;
  usedPile: string;
}

export interface SummaryPileRef {
  status?: string;
  zone?: string;
  pileSize?: string;
  cutOffLevel?: number | null;
  groundLevel?: number | null;
  estimateLength?: number | null;
}

export interface ArchivedPileRef {
  latestDate: string;
  latestDepth: number;
  fileName: string;
  fileCount: number;
}

export interface DailyActivePileRef {
  date?: string;
  machine?: string;
  fromDepth?: string | number;
  toDepth?: string | number;
  status?: string;
}

export interface PcReferenceBundle {
  generatedAt: string;
  summaryFileName: string;
  summaryByPile: Record<string, SummaryPileRef>;
  archivedByPile: Record<string, ArchivedPileRef>;
  dailyActivePiles?: Record<string, DailyActivePileRef>;
}

export interface CmtReferenceBundle {
  ok: boolean;
  source?: 'live' | 'pc_snapshot';
  syncedAt: string;
  pilesCount: number;
  materialsCount: number;
  piles: Record<string, CmtPileRef>;
  materials: Record<string, CmtMaterialRef>;
  pcReference: PcReferenceBundle | null;
}

export interface CloudPileIndexItem {
  pileNo: string;
  block: string;
  updatedAt: number;
  commencementDate: string;
  latestDate: string;
  maxDepth: number;
  totalBlows: number;
  sectionsCount: number;
  hasSetMemo: boolean;
  deviceLabel?: string;
  activeDates?: string[];
}

export const DEFAULT_MACHINES = [
  'EX05',
  'PR06 / HH-05A',
  'DH01 + DH01a - 16T',
  'DH02 + DH02a - 16T',
];

export const DROP_HEIGHTS = [
  '0.1m', '0.2m', '0.3m', '0.4m', '0.5m', '0.6m', '0.7m', '0.8m',
  '0.9m', '1.0m', '1.1m', '1.2m', '1.3m', '1.4m', '1.5m', '1.6m',
  '1.8m', '2.0m', '2.2m', '2.4m', '2.6m',
];

export const ALL_DEPTHS: string[] = Array.from({ length: 132 }, (_, i) => ((i + 1) * 0.5).toFixed(1));
