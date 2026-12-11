export type Language = 'bn' | 'en';
export type LabModule = 1 | 2 | 3;

export type GraphPresetId = 'uniform_vel' | 'uniform_acc' | 'uniform_ret' | 'three_stage';
export type Module3Scenario = 'chase' | 'braking';

export interface IntervalBlock {
  n: number;
  startS: number;
  endS: number;
  deltaS: number;
  isComplete: boolean;
  progress: number;
}

export interface Module1Metrics {
  u: number;
  a: number;
  t: number;
  v: number;
  s: number;
  eq1Rhs: number;
  eq2Rhs: number;
  eq3Rhs: number;
  eq4Lhs: number;
  eq4Rhs: number;
  nSecond: number;
  sNth: number;
  intervals: IntervalBlock[];
  state: 'accelerating' | 'retarding' | 'uniform' | 'rest';
  stopTime: number | null;
}

export interface StageParams {
  preset: GraphPresetId;
  u: number;
  a: number;
  // 3-stage trapezoid parameters
  a1: number;
  t1: number;
  t2: number;
  t3: number;
}

export interface AreaSegment {
  id: string;
  labelBn: string;
  labelEn: string;
  shape: 'rectangle' | 'triangle' | 'trapezoid';
  formula: string;
  area: number;
  tStart: number;
  tEnd: number;
  colorFill: string;
  colorStroke: string;
}

export interface GraphInstant {
  t: number;
  s: number;
  v: number;
  a: number;
  stage: 'accel' | 'cruise' | 'brake' | 'uniform' | 'rest';
  totalTime: number;
  maxS: number;
  minS: number;
  maxV: number;
  minV: number;
  areas: AreaSegment[];
  totalArea: number;
}

export interface ChaseSolution {
  t1: number | null;
  t2: number | null;
  s1: number | null;
  s2: number | null;
  meetingCount: 0 | 1 | 2;
  discriminant: number;
  closestTime: number | null;
  closestGap: number | null;
  minAccToCatch: number | null;
  minAccNoteBn: string;
  minAccNoteEn: string;
  maxTime: number;
  maxDist: number;
}

export interface BrakingSolution {
  u: number;
  tr: number;
  aBrake: number;
  dObs: number;
  s1: number;
  s2: number;
  sTotal: number;
  tBrake: number;
  tStop: number;
  isSafe: boolean;
  margin: number;
  impactSpeed: number;
  impactTime: number | null;
  doubleSpeedS2: number;
  doubleSpeedTotal: number;
}
