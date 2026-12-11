import {
  AreaSegment,
  BrakingSolution,
  ChaseSolution,
  GraphInstant,
  IntervalBlock,
  Module1Metrics,
  StageParams,
} from '../types/simulation';

/**
 * MODULE 1: Uniform Acceleration, Retardation & 4 Core Equations + t-th Second
 */
export function computeModule1(
  u: number,
  a: number,
  tInput: number,
  stopAtZero: boolean,
  selectedNth?: number
): Module1Metrics {
  const stopTime = u > 0 && a < 0 ? -u / a : null;
  const t = stopAtZero && stopTime !== null ? Math.min(tInput, stopTime) : tInput;

  const v = u + a * t;
  const s = u * t + 0.5 * a * t * t;

  const eq1Rhs = u + a * t;
  const eq2Rhs = ((u + v) / 2) * t;
  const eq3Rhs = u * t + 0.5 * a * t * t;
  const eq4Lhs = v * v;
  const eq4Rhs = u * u + 2 * a * s;

  const maxWhole = Math.ceil(Math.max(t, 0.001));
  const intervals: IntervalBlock[] = [];
  for (let n = 1; n <= Math.min(10, maxWhole); n++) {
    const tPrev = n - 1;
    const tCurr = Math.min(t, n);
    if (tCurr <= tPrev + 1e-6) break;
    const startS = u * tPrev + 0.5 * a * tPrev * tPrev;
    const endS = u * tCurr + 0.5 * a * tCurr * tCurr;
    intervals.push({
      n,
      startS,
      endS,
      deltaS: endS - startS,
      isComplete: t >= n - 1e-6,
      progress: Math.min(1, Math.max(0, t - tPrev)),
    });
  }

  const autoNth = Math.max(1, Math.min(10, Math.ceil(t > 0.001 ? t : 1)));
  const nSecond = selectedNth ?? autoNth;
  const sNth = u + 0.5 * a * (2 * nSecond - 1);

  let state: Module1Metrics['state'] = 'uniform';
  if (Math.abs(v) < 0.01 && (Math.abs(a) < 0.01 || (stopAtZero && stopTime !== null && tInput >= stopTime))) {
    state = 'rest';
  } else if (a > 0.001) {
    state = 'accelerating';
  } else if (a < -0.001) {
    state = 'retarding';
  } else {
    state = Math.abs(v) < 0.01 ? 'rest' : 'uniform';
  }

  return {
    u,
    a,
    t,
    v,
    s,
    eq1Rhs,
    eq2Rhs,
    eq3Rhs,
    eq4Lhs,
    eq4Rhs,
    nSecond,
    sNth,
    intervals,
    state,
    stopTime,
  };
}

/**
 * MODULE 2: Synchronized s-t & v-t Graph Engine (Single-stage & 3-Stage Trapezoid)
 */
export function getModule2TotalTime(params: StageParams): number {
  if (params.preset === 'three_stage') {
    return params.t1 + params.t2 + params.t3;
  }
  if (params.preset === 'uniform_ret' && params.a < 0 && params.u > 0) {
    return Math.min(12, Math.max(6, Math.ceil(-params.u / params.a)));
  }
  return 8;
}

export function evaluateModule2Point(params: StageParams, tRaw: number): {
  s: number;
  v: number;
  a: number;
  stage: GraphInstant['stage'];
} {
  const totalT = getModule2TotalTime(params);
  const t = Math.max(0, Math.min(totalT, tRaw));

  if (params.preset !== 'three_stage') {
    const { u, a } = params;
    // For retardation to rest preset, hold at v=0 after stop time if it reaches zero smoothly
    if (params.preset === 'uniform_ret' && a < 0 && u > 0) {
      const tStop = -u / a;
      if (t >= tStop) {
        return {
          s: u * tStop + 0.5 * a * tStop * tStop,
          v: 0,
          a: 0,
          stage: 'rest',
        };
      }
    }
    const v = u + a * t;
    const s = u * t + 0.5 * a * t * t;
    const stage: GraphInstant['stage'] =
      Math.abs(a) < 1e-4 ? (Math.abs(v) < 1e-4 ? 'rest' : 'uniform') : a > 0 ? 'accel' : 'brake';
    return { s, v, a, stage };
  }

  // 3-Stage Journey: Accelerate (0..t1) -> Cruise (t1..t1+t2) -> Brake to 0 (t1+t2..t1+t2+t3)
  const { a1, t1, t2, t3 } = params;
  const vMax = a1 * t1;
  const s1Full = 0.5 * a1 * t1 * t1;
  const s2Full = vMax * t2;
  const a3 = t3 > 0 ? -vMax / t3 : 0;

  if (t <= t1) {
    return {
      s: 0.5 * a1 * t * t,
      v: a1 * t,
      a: a1,
      stage: 'accel',
    };
  }
  if (t <= t1 + t2) {
    const dt = t - t1;
    return {
      s: s1Full + vMax * dt,
      v: vMax,
      a: 0,
      stage: 'cruise',
    };
  }
  const dt = t - (t1 + t2);
  return {
    s: s1Full + s2Full + vMax * dt + 0.5 * a3 * dt * dt,
    v: Math.max(0, vMax + a3 * dt),
    a: a3,
    stage: t >= totalT - 1e-5 ? 'rest' : 'brake',
  };
}

export function computeModule2(params: StageParams, tRaw: number): GraphInstant {
  const totalTime = getModule2TotalTime(params);
  const t = Math.max(0, Math.min(totalTime, tRaw));
  const cur = evaluateModule2Point(params, t);

  // Sample range for axis scaling
  let maxS = 20;
  let minS = 0;
  let maxV = 10;
  let minV = 0;
  const samples = 80;
  for (let i = 0; i <= samples; i++) {
    const ti = (i / samples) * totalTime;
    const pt = evaluateModule2Point(params, ti);
    if (pt.s > maxS) maxS = pt.s;
    if (pt.s < minS) minS = pt.s;
    if (pt.v > maxV) maxV = pt.v;
    if (pt.v < minV) minV = pt.v;
  }

  const areas: AreaSegment[] = [];
  if (params.preset !== 'three_stage') {
    const { u, a } = params;
    const tEff =
      params.preset === 'uniform_ret' && a < 0 && u > 0 ? Math.min(t, -u / a) : t;
    const vEff = u + a * tEff;

    if (Math.abs(a) < 1e-4) {
      areas.push({
        id: 'rect',
        labelBn: 'আয়তক্ষেত্র (u × t)',
        labelEn: 'Rectangle (u × t)',
        shape: 'rectangle',
        formula: `${u.toFixed(1)} × ${tEff.toFixed(2)}`,
        area: u * tEff,
        tStart: 0,
        tEnd: tEff,
        colorFill: 'rgba(5, 150, 105, 0.24)',
        colorStroke: '#059669',
      });
    } else if (Math.abs(u) < 1e-4) {
      areas.push({
        id: 'tri',
        labelBn: 'ত্রিভুজ (½ × t × v)',
        labelEn: 'Triangle (½ × t × v)',
        shape: 'triangle',
        formula: `½ × ${tEff.toFixed(2)} × ${vEff.toFixed(2)}`,
        area: 0.5 * tEff * vEff,
        tStart: 0,
        tEnd: tEff,
        colorFill: 'rgba(5, 150, 105, 0.26)',
        colorStroke: '#059669',
      });
    } else if (a > 0) {
      // Decompose trapezoid into bottom rectangle (u*t) + upper triangle (1/2 * a * t^2)
      areas.push({
        id: 'rect_base',
        labelBn: 'নিচের আয়তক্ষেত্র (u·t)',
        labelEn: 'Base Rectangle (u·t)',
        shape: 'rectangle',
        formula: `${u.toFixed(1)} × ${tEff.toFixed(2)}`,
        area: u * tEff,
        tStart: 0,
        tEnd: tEff,
        colorFill: 'rgba(14, 165, 233, 0.22)',
        colorStroke: '#0284c7',
      });
      areas.push({
        id: 'tri_top',
        labelBn: 'উপরের ত্রিভুজ (½ a t²)',
        labelEn: 'Upper Triangle (½ a t²)',
        shape: 'triangle',
        formula: `½ × ${tEff.toFixed(2)} × (${vEff.toFixed(1)} - ${u.toFixed(1)})`,
        area: 0.5 * a * tEff * tEff,
        tStart: 0,
        tEnd: tEff,
        colorFill: 'rgba(5, 150, 105, 0.28)',
        colorStroke: '#059669',
      });
    } else {
      // Retardation (a < 0)
      areas.push({
        id: 'trap_ret',
        labelBn: vEff <= 0.05 ? 'ত্রিভুজ (½ × u × t)' : 'ট্রাপিজিয়াম (½(u+v)t)',
        labelEn: vEff <= 0.05 ? 'Triangle (½ × u × t)' : 'Trapezoid (½(u+v)t)',
        shape: vEff <= 0.05 ? 'triangle' : 'trapezoid',
        formula: `½ × (${u.toFixed(1)} + ${vEff.toFixed(1)}) × ${tEff.toFixed(2)}`,
        area: 0.5 * (u + vEff) * tEff,
        tStart: 0,
        tEnd: tEff,
        colorFill: 'rgba(5, 150, 105, 0.25)',
        colorStroke: '#059669',
      });
    }
  } else {
    const { a1, t1, t2, t3 } = params;
    const vMax = a1 * t1;
    const a3 = t3 > 0 ? -vMax / t3 : 0;

    // Area 1: Triangle (0 -> min(t, t1))
    const te1 = Math.min(t, t1);
    const v1 = a1 * te1;
    areas.push({
      id: 'stage1',
      labelBn: 'A₁: ত্বরণ ত্রিভুজ',
      labelEn: 'A₁: Accel Triangle',
      shape: 'triangle',
      formula: `½ × ${te1.toFixed(2)} × ${v1.toFixed(1)}`,
      area: 0.5 * te1 * v1,
      tStart: 0,
      tEnd: te1,
      colorFill: 'rgba(5, 150, 105, 0.28)',
      colorStroke: '#059669',
    });

    // Area 2: Rectangle (t1 -> min(t, t1+t2))
    if (t > t1) {
      const te2 = Math.min(t, t1 + t2);
      const dt2 = te2 - t1;
      areas.push({
        id: 'stage2',
        labelBn: 'A₂: সমবেগ আয়তক্ষেত্র',
        labelEn: 'A₂: Cruise Rectangle',
        shape: 'rectangle',
        formula: `${vMax.toFixed(1)} × ${dt2.toFixed(2)}`,
        area: vMax * dt2,
        tStart: t1,
        tEnd: te2,
        colorFill: 'rgba(14, 165, 233, 0.24)',
        colorStroke: '#0284c7',
      });
    }

    // Area 3: Braking Trapezoid/Triangle (t1+t2 -> t)
    if (t > t1 + t2) {
      const te3 = Math.min(t, totalTime);
      const dt3 = te3 - (t1 + t2);
      const vEnd = Math.max(0, vMax + a3 * dt3);
      areas.push({
        id: 'stage3',
        labelBn: vEnd < 0.05 ? 'A₃: ব্রেকিং ত্রিভুজ' : 'A₃: ব্রেকিং ট্রাপিজিয়াম',
        labelEn: vEnd < 0.05 ? 'A₃: Brake Triangle' : 'A₃: Brake Trapezoid',
        shape: vEnd < 0.05 ? 'triangle' : 'trapezoid',
        formula: `½(${vMax.toFixed(1)}+${vEnd.toFixed(1)}) × ${dt3.toFixed(2)}`,
        area: 0.5 * (vMax + vEnd) * dt3,
        tStart: t1 + t2,
        tEnd: te3,
        colorFill: 'rgba(244, 63, 94, 0.22)',
        colorStroke: '#e11d48',
      });
    }
  }

  const totalArea = areas.reduce((acc, item) => acc + item.area, 0);

  return {
    t,
    s: cur.s,
    v: cur.v,
    a: cur.a,
    stage: cur.stage,
    totalTime,
    maxS,
    minS,
    maxV,
    minV,
    areas,
    totalArea,
  };
}

/**
 * MODULE 3A: Two-Body Chase Algebraic Solver
 * s_A(t) = u_A * t + 0.5 * a_A * t^2
 * s_B(t) = d0 + v_B * t
 */
export function solveChase(
  d0: number,
  vB: number,
  uA: number,
  aA: number
): ChaseSolution {
  const roots: number[] = [];
  const diffV = uA - vB;
  const discriminant = diffV * diffV + 2 * aA * d0;

  if (Math.abs(aA) < 1e-6) {
    if (diffV > 1e-6) {
      roots.push(d0 / diffV);
    } else if (d0 <= 1e-6) {
      roots.push(0);
    }
  } else {
    if (discriminant >= -1e-7) {
      const sqrtD = Math.sqrt(Math.max(0, discriminant));
      const r1 = (-diffV - sqrtD) / aA;
      const r2 = (-diffV + sqrtD) / aA;
      const valid = [r1, r2].filter((r) => r >= 0 && Number.isFinite(r)).sort((x, y) => x - y);
      for (const r of valid) {
        if (roots.length === 0 || Math.abs(r - roots[roots.length - 1]) > 1e-3) {
          roots.push(r);
        }
      }
    }
  }

  const t1 = roots.length >= 1 ? roots[0] : null;
  const t2 = roots.length >= 2 ? roots[1] : null;
  const s1 = t1 !== null ? d0 + vB * t1 : null;
  const s2 = t2 !== null ? d0 + vB * t2 : null;

  // Closest approach when never catching up
  let closestTime: number | null = null;
  let closestGap: number | null = null;
  if (roots.length === 0) {
    if (Math.abs(aA) > 1e-6) {
      const tc = (vB - uA) / aA;
      if (tc > 0) {
        closestTime = tc;
        const sA_c = uA * tc + 0.5 * aA * tc * tc;
        const sB_c = d0 + vB * tc;
        closestGap = sB_c - sA_c;
      } else {
        closestTime = 0;
        closestGap = d0;
      }
    } else {
      closestTime = 0;
      closestGap = d0;
    }
  }

  // Minimum acceleration required to catch up
  let minAccToCatch: number | null = null;
  let minAccNoteBn = '';
  let minAccNoteEn = '';

  if (d0 <= 0) {
    minAccToCatch = 0;
    minAccNoteBn = 'শুরু থেকেই মিলিত (d₀ = 0)';
    minAccNoteEn = 'Already aligned at t = 0';
  } else if (uA > vB) {
    // Even with negative acceleration, can catch up as long as a_A >= -(uA - vB)^2 / (2 d0)
    minAccToCatch = -((uA - vB) * (uA - vB)) / (2 * d0);
    minAccNoteBn = `ধরার জন্য a_A ≥ ${minAccToCatch.toFixed(2)} m/s² হতে হবে`;
    minAccNoteEn = `Requires a_A ≥ ${minAccToCatch.toFixed(2)} m/s² to intersect`;
  } else {
    // uA <= vB: requires any aA > 0; compute exact a_A to catch up within 10 s as practical benchmark
    const tBench = 10;
    const aFor10s = (2 * (d0 + (vB - uA) * tBench)) / (tBench * tBench);
    minAccToCatch = aFor10s;
    minAccNoteBn = `যেকোনো a_A > 0 হলেই ধরবে (১০ সে.-এ ধরতে ≥ ${aFor10s.toFixed(2)} m/s²)`;
    minAccNoteEn = `Any a_A > 0 catches up (≥ ${aFor10s.toFixed(2)} m/s² for 10 s)`;
  }

  // Choose clean simulation horizon
  let maxTime = 12;
  if (t2 !== null) {
    maxTime = Math.min(20, Math.max(10, Math.ceil(t2 * 1.25)));
  } else if (t1 !== null) {
    maxTime = Math.min(20, Math.max(10, Math.ceil(t1 * 1.35)));
  } else if (closestTime !== null && closestTime > 0) {
    maxTime = Math.min(18, Math.max(10, Math.ceil(closestTime * 1.8)));
  }

  let maxDist = Math.max(100, d0 + vB * maxTime);
  const sAEnd = uA * maxTime + 0.5 * aA * maxTime * maxTime;
  const sAPeak = aA < 0 && uA > 0 ? -(uA * uA) / (2 * aA) : sAEnd;
  maxDist = Math.max(maxDist, sAEnd, sAPeak, 80);

  return {
    t1,
    t2,
    s1,
    s2,
    meetingCount: roots.length >= 2 ? 2 : roots.length === 1 ? 1 : 0,
    discriminant,
    closestTime,
    closestGap,
    minAccToCatch,
    minAccNoteBn,
    minAccNoteEn,
    maxTime,
    maxDist,
  };
}

/**
 * MODULE 3B: Reaction Time & Braking Distance Solver
 */
export function solveBraking(
  u: number,
  tr: number,
  aBrake: number,
  dObs: number
): BrakingSolution {
  const s1 = u * tr;
  const tBrake = aBrake > 0 ? u / aBrake : 0;
  const s2 = aBrake > 0 ? (u * u) / (2 * aBrake) : 0;
  const sTotal = s1 + s2;
  const tStop = tr + tBrake;

  const isSafe = sTotal < dObs - 1e-4;
  const margin = dObs - sTotal;

  let impactSpeed = 0;
  let impactTime: number | null = null;

  if (!isSafe) {
    if (dObs <= s1) {
      impactSpeed = u;
      impactTime = u > 0 ? dObs / u : 0;
    } else {
      const remDist = dObs - s1;
      const vSq = Math.max(0, u * u - 2 * aBrake * remDist);
      impactSpeed = Math.sqrt(vSq);
      impactTime = tr + (u - impactSpeed) / aBrake;
    }
  }

  const doubleSpeedS2 = (4 * u * u) / (2 * aBrake);
  const doubleSpeedTotal = 2 * u * tr + doubleSpeedS2;

  return {
    u,
    tr,
    aBrake,
    dObs,
    s1,
    s2,
    sTotal,
    tBrake,
    tStop,
    isSafe,
    margin,
    impactSpeed,
    impactTime,
    doubleSpeedS2,
    doubleSpeedTotal,
  };
}

export function evaluateBrakingAtTime(
  sol: BrakingSolution,
  tInput: number
): {
  s: number;
  v: number;
  a: number;
  phase: 'react' | 'brake' | 'stopped' | 'impact';
  tClamped: number;
} {
  const maxT = sol.impactTime !== null ? sol.impactTime : sol.tStop;
  const t = Math.max(0, Math.min(maxT, tInput));

  if (!sol.isSafe && sol.impactTime !== null && tInput >= sol.impactTime - 1e-4) {
    return {
      s: sol.dObs,
      v: sol.impactSpeed,
      a: t <= sol.tr ? 0 : -sol.aBrake,
      phase: 'impact',
      tClamped: sol.impactTime,
    };
  }

  if (t <= sol.tr) {
    return {
      s: sol.u * t,
      v: sol.u,
      a: 0,
      phase: 'react',
      tClamped: t,
    };
  }

  if (t < sol.tStop - 1e-4) {
    const dt = t - sol.tr;
    return {
      s: sol.s1 + sol.u * dt - 0.5 * sol.aBrake * dt * dt,
      v: Math.max(0, sol.u - sol.aBrake * dt),
      a: -sol.aBrake,
      phase: 'brake',
      tClamped: t,
    };
  }

  return {
    s: sol.sTotal,
    v: 0,
    a: 0,
    phase: 'stopped',
    tClamped: sol.tStop,
  };
}
