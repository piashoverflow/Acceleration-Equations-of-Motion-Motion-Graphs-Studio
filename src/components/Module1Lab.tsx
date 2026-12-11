import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Gauge,
  SkipBack,
  SkipForward,
  CheckCircle2,
  RotateCcw,
} from 'lucide-react';
import { Language } from '../types/simulation';
import { fmtNum, fmtSigned, getT } from '../i18n/translations';
import { computeModule1 } from '../utils/physics';
import {
  drawCalibratedRoad,
  drawRoundedRect,
  drawScientificVehicle,
  drawVectorArrow,
  niceStep,
  prepareHiDPICanvas,
} from '../utils/canvasHelpers';
import { ProgressiveSlider } from './ProgressiveSlider';

interface Module1LabProps {
  lang: Language;
  resetSignal: number;
}

export const Module1Lab: React.FC<Module1LabProps> = ({ lang, resetSignal }) => {
  const tr = getT(lang);

  // Default preset: u = 0, a = 4 m/s² so 1:3:5:7 ratio blocks shine immediately!
  const [u, setU] = useState<number>(0);
  const [a, setA] = useState<number>(4);
  const [time, setTime] = useState<number>(5.0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [slowMo, setSlowMo] = useState<boolean>(false);
  const [stopAtZero, setStopAtZero] = useState<boolean>(false);
  const [manualNth, setManualNth] = useState<number | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const isDraggingRef = useRef<boolean>(false);

  // Reset handler triggered by TopNav Reset
  useEffect(() => {
    if (resetSignal > 0) {
      setU(0);
      setA(4);
      setTime(5.0);
      setIsPlaying(false);
      setSlowMo(false);
      setStopAtZero(false);
      setManualNth(null);
    }
  }, [resetSignal]);

  // Physics state
  const metrics = useMemo(
    () => computeModule1(u, a, time, stopAtZero, manualNth ?? undefined),
    [u, a, time, stopAtZero, manualNth]
  );

  // Playback loop (60 FPS smooth dt)
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dtSec = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const rate = slowMo ? 0.25 : 1.0;

      setTime((prev) => {
        const stopT = stopAtZero && u > 0 && a < 0 ? -u / a : 10.0;
        const maxT = Math.min(10.0, stopT);
        const next = prev + dtSec * rate;
        if (next >= maxT) {
          setIsPlaying(false);
          return maxT;
        }
        return next;
      });
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, slowMo, stopAtZero, u, a]);

  // Keep latest state in a ref for clean Canvas rendering
  const stateRef = useRef({ metrics, lang, u, a, time });
  stateRef.current = { metrics, lang, u, a, time };

  // Canvas Resize + Render
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const render = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(320, Math.floor(rect.width));
      const height = Math.max(360, Math.floor(rect.height));
      const ctx = prepareHiDPICanvas(canvas, width, height);
      if (!ctx) return;

      const { metrics: m, lang: currentLang } = stateRef.current;
      const labels = getT(currentLang);

      // Soft studio gradient backdrop
      const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
      bgGrad.addColorStop(0, '#f8fcff');
      bgGrad.addColorStop(0.55, '#f0f9ff');
      bgGrad.addColorStop(1, '#ffffff');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Subtle technical coordinate grid in upper sky area
      ctx.strokeStyle = 'rgba(14, 165, 233, 0.08)';
      ctx.lineWidth = 1;
      for (let gx = 32; gx < width; gx += 32) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, height);
        ctx.stroke();
      }
      for (let gy = 32; gy < height; gy += 32) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(width, gy);
        ctx.stroke();
      }

      // Compute clean calibrated meter domain (default 0..200m, expands smoothly if needed)
      let maxTrack = 200;
      let minTrack = 0;
      const fullS10 = m.u * 10 + 0.5 * m.a * 100;
      const peakS = m.u > 0 && m.a < 0 ? -(m.u * m.u) / (2 * m.a) : m.s;
      const highestS = Math.max(m.s, peakS, m.a >= 0 ? Math.min(450, Math.max(200, fullS10)) : 200);
      if (highestS > 200) {
        maxTrack = Math.ceil(highestS / 50) * 50;
      }
      const lowestS = Math.min(0, m.s);
      if (lowestS < 0) {
        minTrack = Math.floor(lowestS / 40) * 40;
      }
      const tickStep = niceStep(maxTrack - minTrack, 8);

      const padL = 34;
      const padR = 34;
      const trackW = width - padL - padR;
      const mapX = (meters: number) =>
        padL + ((meters - minTrack) / (maxTrack - minTrack)) * trackW;

      // ---- TOP HUD: Digital Speedometer & State Readout ----
      const hudY = 12;
      const hudH = 74;
      drawRoundedRect(ctx, padL, hudY, trackW, hudH, 12);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.97)';
      ctx.fill();
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Analog-Digital Speedometer Gauge on left of HUD
      const gaugeCx = padL + 50;
      const gaugeCy = hudY + 48;
      const gaugeR = 28;
      ctx.beginPath();
      ctx.arc(gaugeCx, gaugeCy, gaugeR, Math.PI, 0, false);
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.stroke();

      const maxDialSpeed = Math.max(40, Math.abs(m.u) + Math.abs(m.a) * 10);
      const speedRatio = Math.min(1, Math.abs(m.v) / maxDialSpeed);
      ctx.beginPath();
      ctx.arc(gaugeCx, gaugeCy, gaugeR, Math.PI, Math.PI + Math.PI * speedRatio, false);
      ctx.strokeStyle = m.v < -0.01 ? '#dc2626' : '#059669';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Speedometer needle
      const needleAng = Math.PI + Math.PI * speedRatio;
      ctx.beginPath();
      ctx.moveTo(gaugeCx, gaugeCy);
      ctx.lineTo(
        gaugeCx + Math.cos(needleAng) * (gaugeR - 6),
        gaugeCy + Math.sin(needleAng) * (gaugeR - 6)
      );
      ctx.strokeStyle = '#020617';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(gaugeCx, gaugeCy, 3.8, 0, Math.PI * 2);
      ctx.fillStyle = '#020617';
      ctx.fill();

      ctx.font = '800 11.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = '#047857';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(`${fmtNum(m.v, 1)} m/s`, gaugeCx, gaugeCy + 5);

      // 4 bold live telemetry readouts inside HUD
      const statStartX = padL + 108;
      const statZoneW = trackW - 122;
      const cols = [
        { k: 't', val: `${fmtNum(m.t, 2)} s`, col: '#020617' },
        { k: 'v(t)', val: `${fmtNum(m.v, 2)} m/s`, col: '#047857' },
        { k: 's(t)', val: `${fmtNum(m.s, 2)} m`, col: '#0369a1' },
        {
          k: 'a',
          val: `${fmtSigned(m.a, 1)} m/s²`,
          col: m.a > 0 ? '#0284c7' : m.a < 0 ? '#dc2626' : '#334155',
        },
      ];
      const colW = statZoneW / cols.length;
      cols.forEach((c, idx) => {
        const cx = statStartX + idx * colW;
        ctx.font = '700 11.5px "IBM Plex Mono", monospace';
        ctx.fillStyle = '#475569';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(c.k, cx, hudY + 14);

        ctx.font = '800 18px "IBM Plex Mono", monospace';
        ctx.fillStyle = c.col;
        ctx.fillText(c.val, cx, hudY + 32);
      });

      // Motion state text line at top-right of HUD
      const stateText =
        m.state === 'accelerating'
          ? `▲ ${labels.m1StateAccel}`
          : m.state === 'retarding'
            ? `▼ ${labels.m1StateRetard}`
            : m.state === 'rest'
              ? `■ ${labels.m1StateRest}`
              : `● ${labels.m1StateUniform}`;
      const stateColor =
        m.state === 'accelerating'
          ? '#0284c7'
          : m.state === 'retarding'
            ? '#dc2626'
            : '#047857';
      ctx.font = '800 12.5px "Plus Jakarta Sans", "Hind Siliguri", sans-serif';
      ctx.fillStyle = stateColor;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillText(stateText, padL + trackW - 14, hudY + 10);

      // ---- CENTER TRACK & BIG RED VEHICLE STAGE ----
      const roadY = Math.round(height * 0.40);
      const roadH = 38;

      // Vector legend cleanly placed above track right side
      ctx.font = '800 12px "Plus Jakarta Sans", "Hind Siliguri", sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      const legY = hudY + hudH + 10;
      const aLegLabel = `● ${m.a < 0 ? labels.m1VecRet : labels.m1VecA}`;
      const aLegW = ctx.measureText(aLegLabel).width;
      ctx.fillStyle = m.a < 0 ? '#dc2626' : '#0284c7';
      ctx.fillText(aLegLabel, padL + trackW, legY);
      ctx.fillStyle = '#059669';
      ctx.fillText(`● ${labels.m1VecV}`, padL + trackW - aLegW - 16, legY);

      // Start origin post at s = 0m
      const zeroX = mapX(0);
      ctx.strokeStyle = 'rgba(5, 150, 105, 0.45)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(zeroX, roadY - 78);
      ctx.lineTo(zeroX, roadY + roadH + 24);
      ctx.stroke();
      ctx.setLineDash([]);

      // Turning/stop point marker when decelerating from positive u
      if (m.stopTime !== null && m.stopTime <= 10) {
        const stopS = m.u * m.stopTime + 0.5 * m.a * m.stopTime * m.stopTime;
        const stopPx = mapX(stopS);
        ctx.save();
        ctx.strokeStyle = '#dc2626';
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(stopPx, roadY - 68);
        ctx.lineTo(stopPx, roadY);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = '800 11.5px "IBM Plex Mono", monospace';
        ctx.fillStyle = '#b91c1c';
        ctx.textAlign = 'center';
        ctx.fillText(`v=0 @ ${fmtNum(stopS, 1)}m`, stopPx, roadY - 82);
        ctx.restore();
      }

      // Draw Calibrated Road
      drawCalibratedRoad(ctx, padL, padL + trackW, roadY, roadH, minTrack, maxTrack, tickStep);

      // Highlight glowing displacement trail along the road from 0 to s(t)
      const carX = Math.max(padL + 22, Math.min(padL + trackW - 22, mapX(m.s)));
      const trailX1 = Math.min(zeroX, carX);
      const trailW = Math.abs(carX - zeroX);
      if (trailW > 2) {
        ctx.fillStyle = 'rgba(5, 150, 105, 0.25)';
        ctx.fillRect(trailX1, roadY + 4, trailW, roadH - 8);
      }

      // Drop vertical tick pins at every integer second along the road
      for (const blk of m.intervals) {
        const xEnd = mapX(blk.endS);
        if (xEnd >= padL && xEnd <= padL + trackW) {
          ctx.beginPath();
          ctx.arc(xEnd, roadY + roadH / 2, 4, 0, Math.PI * 2);
          ctx.fillStyle = blk.n % 2 === 1 ? '#38bdf8' : '#34d399';
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
      }

      // Draw Bigger Crimson Red Vehicle on road
      const wheelRot = m.s * 0.45;
      drawScientificVehicle(ctx, {
        x: carX,
        y: roadY + 9,
        scale: 1.28,
        bodyColor: '#dc2626',
        accentColor: '#f87171',
        darkColor: '#7f1d1d',
        wheelAngle: wheelRot,
        braking: m.a * m.v < -0.05,
        facingLeft: m.v < -0.1,
      });

      // ---- VELOCITY VECTOR (Emerald) & ACCELERATION VECTOR (Sky / Rose) ----
      const vecScaleV = 2.6;
      const vecScaleA = 9.5;
      const maxArrowPx = Math.min(130, trackW * 0.24);

      if (Math.abs(m.v) > 0.05) {
        const lenV = Math.min(maxArrowPx, Math.max(26, Math.abs(m.v) * vecScaleV));
        const dirV = m.v >= 0 ? 1 : -1;
        drawVectorArrow(
          ctx,
          carX,
          roadY - 54,
          carX + dirV * lenV,
          roadY - 54,
          '#059669',
          `v = ${fmtNum(m.v, 1)} m/s`,
          3.5
        );
      }

      if (Math.abs(m.a) > 0.05) {
        const lenA = Math.min(maxArrowPx * 0.85, Math.max(26, Math.abs(m.a) * vecScaleA));
        const dirA = m.a >= 0 ? 1 : -1;
        const aColor = m.a > 0 ? '#0284c7' : '#dc2626';
        drawVectorArrow(
          ctx,
          carX,
          roadY - 88,
          carX + dirA * lenA,
          roadY - 88,
          aColor,
          `a = ${fmtSigned(m.a, 1)} m/s²`,
          3.2
        );
      }

      // ---- CONSECUTIVE SECOND DISTANCE BLOCKS (Placed cleanly below meter ruler with zero overlap) ----
      const blockBandY = roadY + roadH + 34;
      const blockH = 42;

      for (const blk of m.intervals) {
        const x1 = mapX(blk.startS);
        const x2 = mapX(blk.endS);
        const left = Math.max(padL, Math.min(x1, x2));
        const right = Math.min(padL + trackW, Math.max(x1, x2));
        const bw = right - left;
        if (bw < 2) continue;

        const isSelected = blk.n === m.nSecond;
        const isOdd = blk.n % 2 === 1;
        const fillCol = isOdd
          ? isSelected
            ? 'rgba(2, 132, 199, 0.30)'
            : 'rgba(56, 189, 248, 0.20)'
          : isSelected
            ? 'rgba(5, 150, 105, 0.30)'
            : 'rgba(16, 185, 129, 0.20)';
        const strokeCol = isOdd ? '#0284c7' : '#059669';

        drawRoundedRect(ctx, left + 1, blockBandY, Math.max(2, bw - 2), blockH, 7);
        ctx.fillStyle = fillCol;
        ctx.fill();
        ctx.strokeStyle = isSelected ? '#020617' : strokeCol;
        ctx.lineWidth = isSelected ? 2.2 : 1.3;
        ctx.stroke();

        const cx = (left + right) / 2;
        if (bw >= 38) {
          ctx.font = '800 11px "IBM Plex Mono", monospace';
          ctx.fillStyle = isOdd ? '#0369a1' : '#047857';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`${blk.n}s`, cx, blockBandY + 13);

          ctx.font = '800 12px "IBM Plex Mono", monospace';
          ctx.fillStyle = '#020617';
          ctx.fillText(`${fmtNum(blk.deltaS, 1)}m`, cx, blockBandY + 29);
        } else if (bw >= 18) {
          ctx.font = '800 10.5px "IBM Plex Mono", monospace';
          ctx.fillStyle = '#020617';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`${blk.n}s`, cx, blockBandY + blockH / 2);
        }
      }

      // ---- BOTTOM PROPORTIONAL VALUE-DIVIDED AREA BLOCKS (1 : 3 : 5 : 7 ...) ----
      const proofY = blockBandY + blockH + 14;
      const proofH = Math.max(132, height - proofY - 12);
      drawRoundedRect(ctx, padL, proofY, trackW, proofH, 12);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const isOddLawActive = Math.abs(m.u) < 0.01 && Math.abs(m.a) > 0.05;
      const showCount = Math.max(5, Math.min(8, m.intervals.length || 5));

      ctx.font = '800 13px "Plus Jakarta Sans", "Hind Siliguri", sans-serif';
      ctx.fillStyle = isOddLawActive ? '#047857' : '#0369a1';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(
        isOddLawActive
          ? `${labels.m1OddRatioTitle}:  1 : 3 : 5 : 7 : 9 …`
          : currentLang === 'bn'
            ? `প্রতি সেকেন্ডে অতিক্রান্ত দূরত্ব (মান অনুযায়ী ক্ষেত্রফল বিভাজন | Δ = ${fmtSigned(m.a, 1)} m)`
            : `Per-Second Displacements (Proportional Area by Value | Δ = ${fmtSigned(m.a, 1)} m)`,
        padL + 14,
        proofY + 10
      );

      // Compute exact values for all bars so heights/areas are strictly proportional to |s_n|
      const nthValues = Array.from({ length: showCount }, (_, idx) => {
        const n = idx + 1;
        return { n, val: m.u + 0.5 * m.a * (2 * n - 1) };
      });
      const maxAbsVal = Math.max(1, ...nthValues.map((item) => Math.abs(item.val)));

      const chartPadX = 16;
      const cellGap = 8;
      const usableW = trackW - chartPadX * 2 - cellGap * (showCount - 1);
      const cellW = usableW / showCount;

      const labelTopSpace = 34; // space for title
      const labelBotSpace = 26; // space for s_n (1x) tags under baseline
      const valueAboveSpace = 18; // space for numeric value above tallest bar
      const baseLineY = proofY + proofH - labelBotSpace;
      const maxBarH = Math.max(28, baseLineY - (proofY + labelTopSpace + valueAboveSpace));

      // Crisp horizontal baseline
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(padL + chartPadX - 4, baseLineY);
      ctx.lineTo(padL + trackW - chartPadX + 4, baseLineY);
      ctx.stroke();

      for (let idx = 0; idx < showCount; idx++) {
        const { n, val } = nthValues[idx];
        const cx = padL + chartPadX + idx * (cellW + cellGap);
        const reached = m.t >= n - 0.001;
        const isActiveNth = n === m.nSecond;
        const isNeg = val < -0.01;

        const ratio = Math.min(1, Math.abs(val) / maxAbsVal);
        const barH = Math.max(6, ratio * maxBarH);
        const barY = baseLineY - barH;

        // Subtle outer track column background so total capacity is visible
        drawRoundedRect(ctx, cx, proofY + labelTopSpace + valueAboveSpace, cellW, maxBarH, 6);
        ctx.fillStyle = '#f8fafc';
        ctx.fill();

        // Value-proportional filled area block
        drawRoundedRect(ctx, cx, barY, cellW, barH, 6);
        ctx.fillStyle = isNeg
          ? isActiveNth
            ? 'rgba(220, 38, 38, 0.35)'
            : 'rgba(244, 63, 94, 0.24)'
          : isActiveNth
            ? 'rgba(5, 150, 105, 0.36)'
            : n % 2 === 1
              ? reached
                ? 'rgba(2, 132, 199, 0.28)'
                : 'rgba(56, 189, 248, 0.16)'
              : reached
                ? 'rgba(5, 150, 105, 0.26)'
                : 'rgba(16, 185, 129, 0.15)';
        ctx.fill();

        // Draw proportional horizontal unit slices inside bar when u = 0 (1, 3, 5, 7, ... equal sub-blocks!)
        if (isOddLawActive) {
          const oddUnits = 2 * n - 1;
          const unitH = barH / oddUnits;
          if (unitH >= 3.2) {
            ctx.save();
            ctx.strokeStyle =
              n % 2 === 1 ? 'rgba(2, 132, 199, 0.35)' : 'rgba(5, 150, 105, 0.35)';
            ctx.lineWidth = 1;
            for (let uIdx = 1; uIdx < oddUnits; uIdx++) {
              const sy = baseLineY - uIdx * unitH;
              ctx.beginPath();
              ctx.moveTo(cx + 2, sy);
              ctx.lineTo(cx + cellW - 2, sy);
              ctx.stroke();
            }
            ctx.restore();
          }
        }

        // Crisp border around the proportional area block
        drawRoundedRect(ctx, cx, barY, cellW, barH, 6);
        ctx.strokeStyle = isActiveNth
          ? '#020617'
          : isNeg
            ? '#dc2626'
            : n % 2 === 1
              ? '#0284c7'
              : '#059669';
        ctx.lineWidth = isActiveNth ? 2.2 : 1.4;
        ctx.stroke();

        // Bold numeric value sitting cleanly right above each proportional bar
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.font = '800 12.5px "IBM Plex Mono", monospace';
        ctx.fillStyle = isNeg ? '#b91c1c' : isActiveNth ? '#047857' : '#020617';
        ctx.fillText(`${fmtNum(val, 1)}m`, cx + cellW / 2, barY - 4);

        // Bold second & odd-ratio label sitting cleanly below the baseline
        ctx.textBaseline = 'top';
        ctx.font = '800 11.5px "IBM Plex Mono", monospace';
        ctx.fillStyle = isActiveNth ? '#020617' : '#334155';
        ctx.fillText(
          isOddLawActive ? `s${n} (${2 * n - 1}×)` : `s${n} (${n}s)`,
          cx + cellW / 2,
          baseLineY + 6
        );
      }
    };

    render();
    let active = true;
    document.fonts?.ready.then(() => {
      if (active) render();
    });
    const ro = new ResizeObserver(() => render());
    ro.observe(container);
    return () => {
      active = false;
      ro.disconnect();
    };
  }, [metrics, lang, u, a, time]);

  // Interactive scrub on canvas track
  const scrubFromPointer = (clientX: number) => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const pad = 34;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left - pad) / (rect.width - pad * 2)));
    setIsPlaying(false);
    setTime(Number((ratio * 10).toFixed(2)));
  };

  const applyPreset = (presetU: number, presetA: number, haltZero = false) => {
    setIsPlaying(false);
    setU(presetU);
    setA(presetA);
    setStopAtZero(haltZero);
    setManualNth(null);
    setTime(0);
    // Start smoothly after preset selection so motion comes alive
    requestAnimationFrame(() => setIsPlaying(true));
  };

  return (
    <div className="flex flex-col lg:flex-row gap-4 items-start">
      {/* LEFT VERTICAL SIDEBAR (Fixed 340px on Desktop) */}
      <aside className="w-full lg:w-[340px] shrink-0 bg-white/95 backdrop-blur-sm border border-sky-200 rounded-2xl shadow-sm p-4 flex flex-col gap-4">
        <div className="border-b border-sky-100 pb-3">
          <h2 className="text-[15px] font-extrabold text-slate-950">{tr.m1ControlsTitle}</h2>
          <p className="text-xs text-slate-500 mt-0.5">{tr.m1Title}</p>
        </div>

        {/* Quick Preset Buttons */}
        <div className="space-y-1.5">
          <span className="text-xs font-bold text-slate-700">{tr.m1Presets}</span>
          <div className="grid grid-cols-1 gap-1.5">
            <button
              type="button"
              onClick={() => applyPreset(15, 0, false)}
              className={`px-3 py-2 rounded-xl border text-left text-xs font-bold transition-colors cursor-pointer ${
                a === 0 && u === 15
                  ? 'bg-emerald-50 border-emerald-500 text-emerald-900'
                  : 'bg-sky-50/60 border-sky-200 text-slate-800 hover:bg-sky-100/70'
              }`}
            >
              {tr.m1PresetUniform}
            </button>
            <button
              type="button"
              onClick={() => applyPreset(0, 4, false)}
              className={`px-3 py-2 rounded-xl border text-left text-xs font-bold transition-colors cursor-pointer ${
                a === 4 && u === 0
                  ? 'bg-emerald-50 border-emerald-500 text-emerald-900'
                  : 'bg-sky-50/60 border-sky-200 text-slate-800 hover:bg-sky-100/70'
              }`}
            >
              {tr.m1PresetAccel}
            </button>
            <button
              type="button"
              onClick={() => applyPreset(25, -5, true)}
              className={`px-3 py-2 rounded-xl border text-left text-xs font-bold transition-colors cursor-pointer ${
                a === -5 && u === 25
                  ? 'bg-rose-50 border-rose-400 text-rose-900'
                  : 'bg-sky-50/60 border-sky-200 text-slate-800 hover:bg-sky-100/70'
              }`}
            >
              {tr.m1PresetRetard}
            </button>
          </div>
        </div>

        {/* Sliders */}
        <div className="space-y-4 pt-1">
          <ProgressiveSlider
            id="m1-u"
            label={tr.m1InitialVel}
            value={u}
            min={0}
            max={30}
            step={0.5}
            unit={tr.msUnit}
            onChange={(val) => setU(val)}
          />

          <ProgressiveSlider
            id="m1-a"
            label={tr.m1Accel}
            value={a}
            min={-10}
            max={10}
            step={0.5}
            unit={tr.ms2Unit}
            formatValue={(val) => fmtSigned(val, 1)}
            onChange={(val) => setA(val)}
          />

          <ProgressiveSlider
            id="m1-t"
            label={tr.m1TargetTime}
            value={time}
            min={0}
            max={10}
            step={0.05}
            unit={tr.secUnit}
            formatValue={(val) => val.toFixed(2)}
            onChange={(val) => {
              setIsPlaying(false);
              setTime(val);
            }}
          />
        </div>

        {/* Playback Controls */}
        <div className="pt-2 border-t border-sky-100 space-y-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (!isPlaying && time >= 9.95) setTime(0);
                setIsPlaying((p) => !p);
              }}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-xs transition-colors cursor-pointer"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              <span>{isPlaying ? tr.pause : tr.play}</span>
            </button>

            <button
              type="button"
              onClick={() => setSlowMo((s) => !s)}
              className={`inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                slowMo
                  ? 'bg-sky-600 border-sky-600 text-white'
                  : 'bg-sky-50 border-sky-200 text-slate-800 hover:bg-sky-100'
              }`}
            >
              <Gauge className="w-3.5 h-3.5" />
              <span>{slowMo ? tr.slowMo : tr.normalSpeed}</span>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setTime((prev) => Math.max(0, Number((prev - 0.5).toFixed(2))));
              }}
              className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-slate-50 hover:bg-sky-50 border border-sky-200 text-xs font-bold text-slate-700 cursor-pointer"
            >
              <SkipBack className="w-3.5 h-3.5" />
              <span>{tr.stepBack}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setTime((prev) => Math.min(10, Number((prev + 0.5).toFixed(2))));
              }}
              className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-slate-50 hover:bg-sky-50 border border-sky-200 text-xs font-bold text-slate-700 cursor-pointer"
            >
              <span>{tr.stepForward}</span>
              <SkipForward className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setTime(0);
              }}
              className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-slate-50 hover:bg-sky-50 border border-sky-200 text-xs font-bold text-slate-700 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>t = 0</span>
            </button>
          </div>

          {/* Stop at v = 0 option */}
          <label className="flex items-center justify-between gap-2 pt-1 cursor-pointer select-none">
            <span className="text-xs font-semibold text-slate-700">{tr.m1StopAtZero}</span>
            <input
              type="checkbox"
              checked={stopAtZero}
              onChange={(e) => setStopAtZero(e.target.checked)}
              className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
            />
          </label>
        </div>

        {/* t-th second quick selector */}
        <div className="pt-2 border-t border-sky-100 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700">{tr.m1NthSelector}</span>
            <span className="font-mono-num text-xs font-bold text-emerald-700">
              n = {metrics.nSecond}
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((nVal) => {
              const selected = metrics.nSecond === nVal;
              return (
                <button
                  key={nVal}
                  type="button"
                  onClick={() => setManualNth(nVal)}
                  className={`py-1 rounded-lg font-mono-num text-xs font-bold border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'bg-sky-50/50 border-sky-200 text-slate-700 hover:bg-sky-100'
                  }`}
                >
                  {nVal}s
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      {/* CENTER CANVAS STAGE (Viewport-fitted 60 FPS Retina Canvas) */}
      <section className="flex-1 min-w-0 w-full lg:sticky lg:top-[68px] bg-white/95 backdrop-blur-sm border border-sky-200 rounded-2xl shadow-sm p-3 flex flex-col">
        <div className="flex items-center justify-between gap-2 px-1 pb-2">
          <span className="text-[13px] font-extrabold text-slate-950">{tr.m1TrackHeader}</span>
          <span className="text-xs font-bold text-emerald-700">{tr.m1CanvasHint}</span>
        </div>
        <div
          ref={containerRef}
          className="h-[540px] lg:h-[calc(100vh-146px)] lg:min-h-[510px] lg:max-h-[640px] w-full rounded-xl overflow-hidden border border-sky-200 relative select-none cursor-ew-resize"
          onPointerDown={(e) => {
            isDraggingRef.current = true;
            (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
            scrubFromPointer(e.clientX);
          }}
          onPointerMove={(e) => {
            if (!isDraggingRef.current) return;
            scrubFromPointer(e.clientX);
          }}
          onPointerUp={() => {
            isDraggingRef.current = false;
          }}
          onPointerCancel={() => {
            isDraggingRef.current = false;
          }}
        >
          <canvas ref={canvasRef} className="w-full h-full block" />
        </div>
      </section>

      {/* RIGHT TELEMETRY PANEL (330px on Desktop) */}
      <aside className="w-full lg:w-[330px] shrink-0 bg-white/95 backdrop-blur-sm border border-sky-200 rounded-2xl shadow-sm p-4 flex flex-col gap-3.5">
        <div className="flex items-center justify-between border-b border-sky-100 pb-3">
          <h2 className="text-[15px] font-extrabold text-slate-950">{tr.m1TelemetryTitle}</h2>
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {tr.m1EqVerified}
          </span>
        </div>

        {/* Equation 1: v = u + at */}
        <div className="p-3 rounded-xl bg-sky-50/70 border border-sky-200/80 space-y-1">
          <div className="flex items-center justify-between">
            <span className="font-mono-num text-xs font-extrabold text-sky-900">1. v = u + at</span>
            <span className="font-mono-num text-xs font-bold text-emerald-700">
              {fmtNum(metrics.v)} m/s
            </span>
          </div>
          <p className="font-mono-num text-[11.5px] text-slate-700">
            v = {fmtNum(metrics.u, 1)} + ({fmtSigned(metrics.a, 1)})({fmtNum(metrics.t, 2)}) ={' '}
            <strong className="text-slate-950">{fmtNum(metrics.eq1Rhs)} m/s</strong>
          </p>
        </div>

        {/* Equation 2: s = ((u + v) / 2) * t */}
        <div className="p-3 rounded-xl bg-sky-50/70 border border-sky-200/80 space-y-1">
          <div className="flex items-center justify-between">
            <span className="font-mono-num text-xs font-extrabold text-sky-900">
              2. s = ((u + v) / 2) · t
            </span>
            <span className="font-mono-num text-xs font-bold text-emerald-700">
              {fmtNum(metrics.s)} m
            </span>
          </div>
          <p className="font-mono-num text-[11.5px] text-slate-700">
            s = (({fmtNum(metrics.u, 1)} + {fmtNum(metrics.v, 2)}) / 2) × {fmtNum(metrics.t, 2)} ={' '}
            <strong className="text-slate-950">{fmtNum(metrics.eq2Rhs)} m</strong>
          </p>
        </div>

        {/* Equation 3: s = ut + 1/2 a t^2 */}
        <div className="p-3 rounded-xl bg-sky-50/70 border border-sky-200/80 space-y-1">
          <div className="flex items-center justify-between">
            <span className="font-mono-num text-xs font-extrabold text-sky-900">
              3. s = ut + ½at²
            </span>
            <span className="font-mono-num text-xs font-bold text-emerald-700">
              {fmtNum(metrics.s)} m
            </span>
          </div>
          <p className="font-mono-num text-[11.5px] text-slate-700 leading-relaxed">
            s = ({fmtNum(metrics.u, 1)})({fmtNum(metrics.t, 2)}) + 0.5({fmtSigned(metrics.a, 1)})(
            {fmtNum(metrics.t, 2)})² ={' '}
            <strong className="text-slate-950">{fmtNum(metrics.eq3Rhs)} m</strong>
          </p>
        </div>

        {/* Equation 4: v^2 = u^2 + 2as */}
        <div className="p-3 rounded-xl bg-sky-50/70 border border-sky-200/80 space-y-1">
          <div className="flex items-center justify-between">
            <span className="font-mono-num text-xs font-extrabold text-sky-900">
              4. v² = u² + 2as
            </span>
            <span className="font-mono-num text-xs font-bold text-emerald-700">
              {fmtNum(metrics.eq4Lhs, 1)}
            </span>
          </div>
          <p className="font-mono-num text-[11.5px] text-slate-700 leading-relaxed">
            LHS: ({fmtNum(metrics.v, 2)})² ={' '}
            <strong className="text-slate-950">{fmtNum(metrics.eq4Lhs, 1)}</strong>
          </p>
          <p className="font-mono-num text-[11.5px] text-slate-700 leading-relaxed">
            RHS: {fmtNum(metrics.u, 1)}² + 2({fmtSigned(metrics.a, 1)})({fmtNum(metrics.s, 2)}) ={' '}
            <strong className="text-slate-950">{fmtNum(metrics.eq4Rhs, 1)}</strong>
          </p>
        </div>

        {/* t-th Second Displacement Card */}
        <div className="p-3.5 rounded-xl bg-emerald-50/90 border border-emerald-300 space-y-1.5 mt-auto">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-emerald-950">{tr.m1NthCardTitle}</span>
            <span className="font-mono-num text-xs font-bold text-emerald-800">
              n = {metrics.nSecond}
            </span>
          </div>
          <div className="font-mono-num text-xs font-bold text-emerald-900 bg-white/80 rounded-lg px-2.5 py-1.5 border border-emerald-200">
            {tr.m1NthFormula}
          </div>
          <p className="font-mono-num text-[11.5px] text-slate-800 leading-relaxed">
            s<sub>{metrics.nSecond}</sub> = {fmtNum(metrics.u, 1)} + 0.5({fmtSigned(metrics.a, 1)})(2×
            {metrics.nSecond} − 1)
          </p>
          <div className="flex items-baseline justify-between pt-1 border-t border-emerald-200/80">
            <span className="text-xs font-semibold text-emerald-900">
              {metrics.nSecond} {tr.m1NthSub}
            </span>
            <span className="font-mono-num text-lg font-extrabold text-emerald-700">
              {fmtNum(metrics.sNth, 2)} m
            </span>
          </div>
        </div>
      </aside>
    </div>
  );
};
