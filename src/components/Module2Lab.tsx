import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Play, Pause, Gauge, Layers, RotateCcw } from 'lucide-react';
import { GraphPresetId, Language, StageParams } from '../types/simulation';
import { fmtNum, fmtSigned, getT } from '../i18n/translations';
import { computeModule2, evaluateModule2Point, getModule2TotalTime } from '../utils/physics';
import {
  drawCalibratedRoad,
  drawRoundedRect,
  drawScientificVehicle,
  drawVectorArrow,
  niceStep,
  prepareHiDPICanvas,
} from '../utils/canvasHelpers';
import { ProgressiveSlider } from './ProgressiveSlider';

interface Module2LabProps {
  lang: Language;
  resetSignal: number;
}

const DEFAULT_STAGE_PARAMS: StageParams = {
  preset: 'three_stage',
  u: 0,
  a: 3,
  a1: 4,
  t1: 3,
  t2: 4,
  t3: 3,
};

export const Module2Lab: React.FC<Module2LabProps> = ({ lang, resetSignal }) => {
  const tr = getT(lang);

  const [params, setParams] = useState<StageParams>(DEFAULT_STAGE_PARAMS);
  const [time, setTime] = useState<number>(7.0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [slowMo, setSlowMo] = useState<boolean>(false);
  const [showAreaBreakdown, setShowAreaBreakdown] = useState<boolean>(true);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragModeRef = useRef<'none' | 'st' | 'vt'>('none');
  const plotBoundsRef = useRef<{
    st: { x: number; y: number; w: number; h: number };
    vt: { x: number; y: number; w: number; h: number };
    totalT: number;
  }>({
    st: { x: 0, y: 0, w: 1, h: 1 },
    vt: { x: 0, y: 0, w: 1, h: 1 },
    totalT: 10,
  });

  useEffect(() => {
    if (resetSignal > 0) {
      setParams(DEFAULT_STAGE_PARAMS);
      setTime(7.0);
      setIsPlaying(false);
      setSlowMo(false);
      setShowAreaBreakdown(true);
    }
  }, [resetSignal]);

  const totalTime = useMemo(() => getModule2TotalTime(params), [params]);

  useEffect(() => {
    if (time > totalTime) setTime(totalTime);
  }, [totalTime, time]);

  const instant = useMemo(() => computeModule2(params, time), [params, time]);

  // Playback loop
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const rate = slowMo ? 0.25 : 1.0;

      setTime((prev) => {
        const next = prev + dt * rate;
        if (next >= totalTime) {
          setIsPlaying(false);
          return totalTime;
        }
        return next;
      });
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, slowMo, totalTime]);

  const selectPreset = (preset: GraphPresetId) => {
    setIsPlaying(false);
    if (preset === 'uniform_vel') {
      setParams((p) => ({ ...p, preset, u: 10, a: 0 }));
      setTime(5.0);
    } else if (preset === 'uniform_acc') {
      setParams((p) => ({ ...p, preset, u: 0, a: 3 }));
      setTime(5.0);
    } else if (preset === 'uniform_ret') {
      setParams((p) => ({ ...p, preset, u: 24, a: -4 }));
      setTime(4.0);
    } else {
      setParams({ ...DEFAULT_STAGE_PARAMS, preset: 'three_stage' });
      setTime(7.0);
    }
  };

  // Keep fresh state in ref for canvas renderer
  const renderStateRef = useRef({ params, instant, showAreaBreakdown, lang });
  renderStateRef.current = { params, instant, showAreaBreakdown, lang };

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const render = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(360, Math.floor(rect.width));
      const height = Math.max(380, Math.floor(rect.height));
      const ctx = prepareHiDPICanvas(canvas, width, height);
      if (!ctx) return;

      const { params: p, instant: inst, showAreaBreakdown: breakdown, lang: curLang } =
        renderStateRef.current;
      const labels = getT(curLang);

      // Background
      ctx.fillStyle = '#f8fcff';
      ctx.fillRect(0, 0, width, height);

      // ---- TIER 1 (TOP STRIP): SYNCHRONIZED TRACK & BIG RED VEHICLE ----
      const stripPad = 14;
      const stripH = 144;
      drawRoundedRect(ctx, stripPad, 10, width - stripPad * 2, stripH, 12);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Bold Header inside track strip
      ctx.font = '800 13px "Plus Jakarta Sans", "Hind Siliguri", sans-serif';
      ctx.fillStyle = '#020617';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(labels.m2TrackStrip, stripPad + 14, 18);

      // Bold Stage & Live telemetry text on top right
      const stageMap: Record<typeof inst.stage, { text: string; color: string }> = {
        accel: { text: `▲ ${labels.m2StageAccel}`, color: '#0284c7' },
        cruise: { text: `● ${labels.m2StageCruise}`, color: '#059669' },
        brake: { text: `▼ ${labels.m2StageBrake}`, color: '#dc2626' },
        uniform: { text: `● ${labels.m2StageUniform}`, color: '#059669' },
        rest: { text: `■ ${labels.m2StageRest}`, color: '#334155' },
      };
      const stInfo = stageMap[inst.stage];
      ctx.font = '800 12.5px "IBM Plex Mono", "Hind Siliguri", sans-serif';
      ctx.fillStyle = stInfo.color;
      ctx.textAlign = 'right';
      ctx.fillText(
        `${stInfo.text}  |  t=${fmtNum(inst.t, 2)}s  |  s=${fmtNum(inst.s, 1)}m  |  v=${fmtNum(inst.v, 1)}m/s`,
        width - stripPad - 14,
        18
      );

      // Calibrated Road inside top strip
      const roadL = stripPad + 24;
      const roadR = width - stripPad - 24;
      const roadY = 100;
      const roadH = 26;
      const trackMinM = inst.minS < -0.01 ? Math.floor(inst.minS / 20) * 20 : 0;
      const trackMaxM = Math.max(40, Math.ceil((inst.maxS * 1.08) / 20) * 20);
      const roadStep = niceStep(trackMaxM - trackMinM, 7);

      drawCalibratedRoad(ctx, roadL, roadR, roadY, roadH, trackMinM, trackMaxM, roadStep);

      const mapTrackX = (m: number) =>
        roadL + ((m - trackMinM) / (trackMaxM - trackMinM)) * (roadR - roadL);

      // Shaded displacement bar along road
      const x0Track = mapTrackX(0);
      const xCar = Math.max(roadL + 22, Math.min(roadR - 22, mapTrackX(inst.s)));
      ctx.fillStyle = 'rgba(5, 150, 105, 0.28)';
      ctx.fillRect(Math.min(x0Track, xCar), roadY + 4, Math.abs(xCar - x0Track), roadH - 8);

      // Bigger Crimson Red Vehicle
      drawScientificVehicle(ctx, {
        x: xCar,
        y: roadY + 7,
        scale: 1.12,
        bodyColor: '#dc2626',
        accentColor: '#f87171',
        darkColor: '#7f1d1d',
        wheelAngle: inst.s * 0.45,
        braking: inst.a < -0.05 && inst.v > 0.05,
        facingLeft: inst.v < -0.1,
      });

      // Attached vectors above vehicle
      if (Math.abs(inst.v) > 0.05) {
        const lenV = Math.min(95, Math.max(26, Math.abs(inst.v) * 2.8));
        drawVectorArrow(
          ctx,
          xCar,
          roadY - 43,
          xCar + (inst.v >= 0 ? 1 : -1) * lenV,
          roadY - 43,
          '#059669',
          `v=${fmtNum(inst.v, 1)}`,
          3
        );
      }
      if (Math.abs(inst.a) > 0.05) {
        const lenA = Math.min(82, Math.max(24, Math.abs(inst.a) * 9));
        drawVectorArrow(
          ctx,
          xCar,
          roadY - 66,
          xCar + (inst.a >= 0 ? 1 : -1) * lenA,
          roadY - 66,
          inst.a > 0 ? '#0284c7' : '#dc2626',
          `a=${fmtSigned(inst.a, 1)}`,
          2.6
        );
      }

      // ---- TIER 2 (BOTTOM): SIDE-BY-SIDE s-t AND v-t PLOTS (100% INSIDE FRAME) ----
      const plotsTop = 10 + stripH + 12;
      const plotsBottom = height - 10;
      const plotsH = Math.max(260, plotsBottom - plotsTop);
      const gap = 12;
      const singleW = (width - stripPad * 2 - gap) / 2;

      const stCard = { x: stripPad, y: plotsTop, w: singleW, h: plotsH };
      const vtCard = { x: stripPad + singleW + gap, y: plotsTop, w: singleW, h: plotsH };

      // Card backgrounds
      for (const card of [stCard, vtCard]) {
        drawRoundedRect(ctx, card.x, card.y, card.w, card.h, 12);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = '#7dd3fc';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      // Generous padding so titles, axis units, and bottom time ticks NEVER clip or overlap
      const padL = 52;
      const padR = 20;
      const padT = 52;
      const padB = 42;

      const stPlot = {
        x: stCard.x + padL,
        y: stCard.y + padT,
        w: Math.max(60, stCard.w - padL - padR),
        h: Math.max(80, stCard.h - padT - padB),
      };
      const vtPlot = {
        x: vtCard.x + padL,
        y: vtCard.y + padT,
        w: Math.max(60, vtCard.w - padL - padR),
        h: Math.max(80, vtCard.h - padT - padB),
      };
      plotBoundsRef.current = { st: stPlot, vt: vtPlot, totalT: inst.totalTime };

      // Bold Plot Titles (cleanly separated above plot area)
      ctx.font = '800 13px "Plus Jakarta Sans", "Hind Siliguri", sans-serif';
      ctx.fillStyle = '#020617';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(labels.m2StTitle, stCard.x + 14, stCard.y + 11);
      ctx.fillText(labels.m2VtTitle, vtCard.x + 14, vtCard.y + 11);

      // Exact Axis ranges (zero bogus negative whitespace when values >= 0!)
      const tMax = inst.totalTime;
      const sMin = inst.minS < -0.01 ? Math.floor((inst.minS - 5) / 10) * 10 : 0;
      const sMax = Math.max(20, Math.ceil((inst.maxS * 1.15) / 10) * 10);
      const vMin = inst.minV < -0.01 ? Math.floor((inst.minV - 2) / 5) * 5 : 0;
      const vMax = Math.max(12, Math.ceil((inst.maxV * 1.2) / 4) * 4);

      const stMapX = (ti: number) => stPlot.x + (ti / tMax) * stPlot.w;
      const stMapY = (si: number) => stPlot.y + stPlot.h - ((si - sMin) / (sMax - sMin)) * stPlot.h;

      const vtMapX = (ti: number) => vtPlot.x + (ti / tMax) * vtPlot.w;
      const vtMapY = (vi: number) => vtPlot.y + vtPlot.h - ((vi - vMin) / (vMax - vMin)) * vtPlot.h;

      // Helper to render crisp bold axes and grid strictly inside each card
      const drawGridAndAxes = (
        plot: { x: number; y: number; w: number; h: number },
        yMin: number,
        yMax: number,
        yUnit: string
      ) => {
        const yStep = niceStep(yMax - yMin, 5);
        const tStep = niceStep(tMax, 5);

        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 1.1;
        ctx.font = '700 11.5px "IBM Plex Mono", monospace';
        ctx.fillStyle = '#0f172a';

        // Horizontal gridlines
        const firstY = Math.ceil(yMin / yStep) * yStep;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        for (let yv = firstY; yv <= yMax + 1e-6; yv += yStep) {
          const py = plot.y + plot.h - ((yv - yMin) / (yMax - yMin)) * plot.h;
          ctx.beginPath();
          ctx.moveTo(plot.x, py);
          ctx.lineTo(plot.x + plot.w, py);
          ctx.stroke();
          ctx.fillText(`${Math.round(yv)}`, plot.x - 7, py);
        }

        // Vertical gridlines
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        for (let tv = 0; tv <= tMax + 1e-6; tv += tStep) {
          const px = plot.x + (tv / tMax) * plot.w;
          ctx.beginPath();
          ctx.moveTo(px, plot.y);
          ctx.lineTo(px, plot.y + plot.h);
          ctx.stroke();
          ctx.fillText(`${tv}s`, px, plot.y + plot.h + 6);
        }

        // Main X=0 and Y=0 axes
        const yZeroPx = plot.y + plot.h - ((0 - yMin) / (yMax - yMin)) * plot.h;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(plot.x, plot.y);
        ctx.lineTo(plot.x, plot.y + plot.h);
        ctx.moveTo(plot.x, yZeroPx);
        ctx.lineTo(plot.x + plot.w, yZeroPx);
        ctx.stroke();

        // Bold Axis unit labels neatly positioned without overlapping title or card border
        ctx.font = '800 11.5px "IBM Plex Mono", monospace';
        ctx.fillStyle = '#0369a1';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText(yUnit, plot.x - 2, plot.y - 6);

        ctx.fillStyle = '#0f172a';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'top';
        ctx.fillText('t (s)', plot.x + plot.w, plot.y + plot.h + 22);
      };

      drawGridAndAxes(stPlot, sMin, sMax, 's (m)');
      drawGridAndAxes(vtPlot, vMin, vMax, 'v (m/s)');

      // ===================== LEFT PLOT: s-t GRAPH + TANGENT TOOL =====================
      const samples = 140;

      // Full curve preview (dashed light blue)
      ctx.save();
      ctx.strokeStyle = 'rgba(2, 132, 199, 0.34)';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      for (let i = 0; i <= samples; i++) {
        const ti = (i / samples) * tMax;
        const pt = evaluateModule2Point(p, ti);
        const px = stMapX(ti);
        const py = stMapY(pt.s);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();

      // Active traced curve 0 -> t
      ctx.save();
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 3.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      const activeSamples = Math.max(2, Math.ceil((inst.t / tMax) * samples));
      for (let i = 0; i <= activeSamples; i++) {
        const ti = (i / activeSamples) * inst.t;
        const pt = evaluateModule2Point(p, ti);
        const px = stMapX(ti);
        const py = stMapY(pt.s);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();

      // Interactive Tangent Line & Right-Triangle Rise/Run (Δs / Δt = v)
      const curStX = stMapX(inst.t);
      const curStY = stMapY(inst.s);

      // Vertical time cursor line
      ctx.save();
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(curStX, stPlot.y);
      ctx.lineTo(curStX, stPlot.y + stPlot.h);
      ctx.stroke();
      ctx.restore();

      // Clip tangent drawing inside stPlot
      ctx.save();
      ctx.beginPath();
      ctx.rect(stPlot.x, stPlot.y, stPlot.w, stPlot.h);
      ctx.clip();

      const tanSpan = Math.max(1.2, tMax * 0.22);
      const tTanA = inst.t - tanSpan;
      const tTanB = inst.t + tanSpan;
      const sTanA = inst.s + inst.v * (tTanA - inst.t);
      const sTanB = inst.s + inst.v * (tTanB - inst.t);

      // Extended tangent line
      ctx.strokeStyle = '#059669';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(stMapX(tTanA), stMapY(sTanA));
      ctx.lineTo(stMapX(tTanB), stMapY(sTanB));
      ctx.stroke();

      // Right-triangle Rise/Run (Δt, Δs) — smartly flip left if near right edge so Δs label never clips!
      const dtTri = inst.t + tMax * 0.16 <= tMax * 0.84 ? tMax * 0.16 : -tMax * 0.16;
      const tTriEnd = inst.t + dtTri;
      const sTriEnd = inst.s + inst.v * dtTri;
      const triX1 = curStX;
      const triY1 = curStY;
      const triX2 = stMapX(tTriEnd);
      const triY2 = stMapY(sTriEnd);

      // Shaded triangle fill
      ctx.fillStyle = 'rgba(5, 150, 105, 0.16)';
      ctx.beginPath();
      ctx.moveTo(triX1, triY1);
      ctx.lineTo(triX2, triY1);
      ctx.lineTo(triX2, triY2);
      ctx.closePath();
      ctx.fill();

      // Δt horizontal leg
      ctx.strokeStyle = '#020617';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(triX1, triY1);
      ctx.lineTo(triX2, triY1);
      ctx.stroke();

      // Δs vertical leg
      ctx.strokeStyle = '#059669';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(triX2, triY1);
      ctx.lineTo(triX2, triY2);
      ctx.stroke();

      // Bold Δt & Δs labels positioned safely inside plot bounds
      ctx.font = '800 11.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = '#020617';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(`Δt=${fmtNum(Math.abs(dtTri), 1)}s`, (triX1 + triX2) / 2, triY1 + 5);

      const dsLabel = `Δs=${fmtNum(Math.abs(inst.v * dtTri), 1)}m`;
      const dsW = ctx.measureText(dsLabel).width;
      const canFitRight = triX2 + dsW + 8 < stPlot.x + stPlot.w;
      ctx.fillStyle = '#047857';
      ctx.textAlign = canFitRight && dtTri > 0 ? 'left' : 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        dsLabel,
        canFitRight && dtTri > 0 ? triX2 + 5 : triX2 - 5,
        (triY1 + triY2) / 2
      );
      ctx.restore();

      // Interactive point handle on s-t curve
      ctx.beginPath();
      ctx.arc(curStX, curStY, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = '#059669';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Bold Slope callout badge in top-left of s-t plot
      const slopeBadgeText = `Slope = Δs/Δt = ${fmtNum(inst.v, 2)} m/s`;
      ctx.font = '800 12px "IBM Plex Mono", monospace';
      const sbW = ctx.measureText(slopeBadgeText).width + 16;
      drawRoundedRect(ctx, stPlot.x + 8, stPlot.y + 8, sbW, 24, 6);
      ctx.fillStyle = 'rgba(236, 253, 245, 0.96)';
      ctx.fill();
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = '#065f46';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(slopeBadgeText, stPlot.x + 16, stPlot.y + 20);

      // ===================== RIGHT PLOT: v-t GRAPH + SHADED GEOMETRIC AREA =====================
      const vZeroY = vtMapY(0);

      // Shade geometric areas under v-t curve from 0 -> t
      if (inst.t > 0.01) {
        if (!breakdown || p.preset !== 'three_stage') {
          if (breakdown && p.preset !== 'three_stage' && p.u > 0 && p.a > 0) {
            // Explicitly draw Base Rectangle (u*t) + Upper Triangle (0.5*a*t^2)
            const x0 = vtMapX(0);
            const xt = vtMapX(inst.t);
            const yu = vtMapY(p.u);
            const yv = vtMapY(inst.v);

            // Base rectangle
            ctx.fillStyle = 'rgba(14, 165, 233, 0.24)';
            ctx.fillRect(x0, yu, xt - x0, vZeroY - yu);
            ctx.strokeStyle = 'rgba(2, 132, 199, 0.75)';
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.moveTo(x0, yu);
            ctx.lineTo(xt, yu);
            ctx.stroke();
            ctx.setLineDash([]);

            // Upper triangle
            ctx.fillStyle = 'rgba(5, 150, 105, 0.30)';
            ctx.beginPath();
            ctx.moveTo(x0, yu);
            ctx.lineTo(xt, yu);
            ctx.lineTo(xt, yv);
            ctx.closePath();
            ctx.fill();

            if (xt - x0 > 50) {
              ctx.font = '800 11.5px "IBM Plex Mono", monospace';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillStyle = '#0369a1';
              ctx.fillText(`u·t=${fmtNum(p.u * inst.t, 1)}m`, (x0 + xt) / 2, (yu + vZeroY) / 2);
              ctx.fillStyle = '#047857';
              ctx.fillText(
                `½at²=${fmtNum(0.5 * p.a * inst.t * inst.t, 1)}m`,
                x0 + (xt - x0) * 0.66,
                yu - (yu - yv) * 0.34
              );
            }
          } else {
            // Single translucent Emerald polygon under v(t)
            ctx.fillStyle = 'rgba(5, 150, 105, 0.26)';
            ctx.beginPath();
            ctx.moveTo(vtMapX(0), vZeroY);
            const areaSteps = Math.max(2, Math.ceil((inst.t / tMax) * 80));
            for (let i = 0; i <= areaSteps; i++) {
              const ti = (i / areaSteps) * inst.t;
              const pt = evaluateModule2Point(p, ti);
              ctx.lineTo(vtMapX(ti), vtMapY(pt.v));
            }
            ctx.lineTo(vtMapX(inst.t), vZeroY);
            ctx.closePath();
            ctx.fill();

            // Bold Center label
            const midX = vtMapX(inst.t * 0.5);
            const midV = evaluateModule2Point(p, inst.t * 0.5).v;
            if (vtMapX(inst.t) - vtMapX(0) > 42 && Math.abs(midV) > 1) {
              ctx.font = '800 12.5px "IBM Plex Mono", monospace';
              ctx.fillStyle = '#064e3b';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(
                `Area = ${fmtNum(inst.totalArea, 1)} m`,
                midX,
                (vtMapY(midV) + vZeroY) / 2
              );
            }
          }
        } else {
          // 3-Stage Trapezoid Breakdown (A1 Triangle + A2 Rectangle + A3 Braking Triangle/Trapezoid)
          for (const seg of inst.areas) {
            if (seg.tEnd <= seg.tStart + 1e-4) continue;
            const xA = vtMapX(seg.tStart);
            const xB = vtMapX(seg.tEnd);
            const vA = evaluateModule2Point(p, seg.tStart).v;
            const vB = evaluateModule2Point(p, seg.tEnd).v;

            ctx.fillStyle = seg.colorFill;
            ctx.beginPath();
            ctx.moveTo(xA, vZeroY);
            ctx.lineTo(xA, vtMapY(vA));
            ctx.lineTo(xB, vtMapY(vB));
            ctx.lineTo(xB, vZeroY);
            ctx.closePath();
            ctx.fill();

            // Vertical partition dashed divider
            if (seg.tStart > 0) {
              ctx.save();
              ctx.strokeStyle = seg.colorStroke;
              ctx.setLineDash([4, 3]);
              ctx.lineWidth = 1.5;
              ctx.beginPath();
              ctx.moveTo(xA, vZeroY);
              ctx.lineTo(xA, vtMapY(vA));
              ctx.stroke();
              ctx.restore();
            }

            if (xB - xA > 32) {
              const cx = (xA + xB) / 2;
              const cy = vZeroY - Math.min(36, (vZeroY - vtMapY(Math.max(vA, vB))) * 0.42);
              const tag = seg.id === 'stage1' ? 'A₁' : seg.id === 'stage2' ? 'A₂' : 'A₃';
              ctx.font = '800 12px "IBM Plex Mono", monospace';
              ctx.fillStyle = '#020617';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(`${tag}=${fmtNum(seg.area, 1)}m`, cx, cy);
            }
          }
        }
      }

      // Full v-t curve preview
      ctx.save();
      ctx.strokeStyle = 'rgba(5, 150, 105, 0.34)';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      for (let i = 0; i <= samples; i++) {
        const ti = (i / samples) * tMax;
        const pt = evaluateModule2Point(p, ti);
        const px = vtMapX(ti);
        const py = vtMapY(pt.v);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();

      // Active traced v-t curve 0 -> t
      ctx.save();
      ctx.strokeStyle = '#059669';
      ctx.lineWidth = 3.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i <= activeSamples; i++) {
        const ti = (i / activeSamples) * inst.t;
        const pt = evaluateModule2Point(p, ti);
        const px = vtMapX(ti);
        const py = vtMapY(pt.v);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();

      // v-t Slope Triangle (Δv / Δt = a)
      const curVtX = vtMapX(inst.t);
      const curVtY = vtMapY(inst.v);

      ctx.save();
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(curVtX, vtPlot.y);
      ctx.lineTo(curVtX, vtPlot.y + vtPlot.h);
      ctx.stroke();
      ctx.restore();

      if (Math.abs(inst.a) > 0.05) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(vtPlot.x, vtPlot.y, vtPlot.w, vtPlot.h);
        ctx.clip();
        const dtV = inst.t + 1.0 <= tMax * 0.86 ? 1.0 : -1.0;
        const vx2 = vtMapX(inst.t + dtV);
        const vy2 = vtMapY(inst.v + inst.a * dtV);
        const aCol = inst.a > 0 ? '#0284c7' : '#dc2626';

        ctx.strokeStyle = '#020617';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(curVtX, curVtY);
        ctx.lineTo(vx2, curVtY);
        ctx.stroke();

        ctx.strokeStyle = aCol;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(vx2, curVtY);
        ctx.lineTo(vx2, vy2);
        ctx.stroke();

        ctx.font = '800 11.5px "IBM Plex Mono", monospace';
        ctx.fillStyle = aCol;
        ctx.textAlign = dtV > 0 ? 'left' : 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          `Δv=${fmtSigned(inst.a * dtV, 1)}`,
          vx2 + (dtV > 0 ? 5 : -5),
          (curVtY + vy2) / 2
        );
        ctx.restore();
      }

      // Interactive point handle on v-t curve
      ctx.beginPath();
      ctx.arc(curVtX, curVtY, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = '#0284c7';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Bold Area & Slope callout badge in top-right of v-t plot
      const areaBadgeText = `Area = ${fmtNum(inst.totalArea, 1)}m | a = ${fmtSigned(inst.a, 1)}`;
      ctx.font = '800 12px "IBM Plex Mono", monospace';
      const abW = ctx.measureText(areaBadgeText).width + 16;
      drawRoundedRect(ctx, vtPlot.x + vtPlot.w - abW - 6, vtPlot.y + 8, abW, 24, 6);
      ctx.fillStyle = 'rgba(240, 249, 255, 0.96)';
      ctx.fill();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = '#0369a1';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(areaBadgeText, vtPlot.x + vtPlot.w - 14, vtPlot.y + 20);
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
  }, [params, instant, showAreaBreakdown, lang]);

  // Pointer scrubbing on either s-t or v-t graph
  const scrubFromPlotPointer = (clientX: number, clientY: number, startDrag: boolean) => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const { st, vt, totalT } = plotBoundsRef.current;

    if (startDrag) {
      if (x >= st.x - 16 && x <= st.x + st.w + 16 && y >= st.y - 16 && y <= st.y + st.h + 24) {
        dragModeRef.current = 'st';
      } else if (
        x >= vt.x - 16 &&
        x <= vt.x + vt.w + 16 &&
        y >= vt.y - 16 &&
        y <= vt.y + vt.h + 24
      ) {
        dragModeRef.current = 'vt';
      } else {
        dragModeRef.current = 'none';
      }
    }

    const mode = dragModeRef.current;
    if (mode === 'none') return;
    const box = mode === 'st' ? st : vt;
    const ratio = Math.max(0, Math.min(1, (x - box.x) / box.w));
    setIsPlaying(false);
    setTime(Number((ratio * totalT).toFixed(2)));
  };

  const curveShapeText =
    Math.abs(instant.a) < 0.01
      ? tr.m2CurveLinear
      : instant.a > 0
        ? tr.m2CurveUp
        : tr.m2CurveDown;

  return (
    <div className="flex flex-col lg:flex-row gap-4 items-start">
      {/* LEFT VERTICAL SIDEBAR (340px) */}
      <aside className="w-full lg:w-[340px] shrink-0 bg-white/95 backdrop-blur-sm border border-sky-200 rounded-2xl shadow-sm p-4 flex flex-col gap-4">
        <div className="border-b border-sky-100 pb-3">
          <h2 className="text-[15px] font-extrabold text-slate-950">{tr.m2ControlsTitle}</h2>
          <p className="text-xs text-slate-500 mt-0.5">{tr.m2Title}</p>
        </div>

        {/* 4 Preset Journeys */}
        <div className="space-y-1.5">
          <span className="text-xs font-bold text-slate-700">{tr.m2PresetLabel}</span>
          <div className="grid grid-cols-1 gap-1.5">
            {(
              [
                { id: 'uniform_vel', label: tr.m2Preset1 },
                { id: 'uniform_acc', label: tr.m2Preset2 },
                { id: 'uniform_ret', label: tr.m2Preset3 },
                { id: 'three_stage', label: tr.m2Preset4 },
              ] as { id: GraphPresetId; label: string }[]
            ).map((item) => {
              const active = params.preset === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectPreset(item.id)}
                  className={`px-3 py-2 rounded-xl border text-left text-xs font-bold transition-colors cursor-pointer ${
                    active
                      ? 'bg-emerald-50 border-emerald-500 text-emerald-950'
                      : 'bg-sky-50/60 border-sky-200 text-slate-800 hover:bg-sky-100/70'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Dynamic Sliders based on Preset Mode */}
        <div className="space-y-3.5 pt-1">
          {params.preset !== 'three_stage' ? (
            <>
              <ProgressiveSlider
                id="m2-u"
                label={tr.m1InitialVel}
                value={params.u}
                min={0}
                max={30}
                step={1}
                unit={tr.msUnit}
                onChange={(val) => setParams((p) => ({ ...p, u: val }))}
              />
              <ProgressiveSlider
                id="m2-a"
                label={tr.m1Accel}
                value={params.a}
                min={-8}
                max={8}
                step={0.5}
                unit={tr.ms2Unit}
                formatValue={(val) => fmtSigned(val, 1)}
                onChange={(val) => setParams((p) => ({ ...p, a: val }))}
              />
            </>
          ) : (
            <>
              <ProgressiveSlider
                id="m2-a1"
                label={tr.m2Acc1}
                value={params.a1}
                min={1}
                max={6}
                step={0.5}
                unit={tr.ms2Unit}
                onChange={(val) => setParams((p) => ({ ...p, a1: val }))}
              />
              <ProgressiveSlider
                id="m2-t1"
                label={tr.m2T1}
                value={params.t1}
                min={1}
                max={5}
                step={0.5}
                unit={tr.secUnit}
                onChange={(val) => setParams((p) => ({ ...p, t1: val }))}
              />
              <ProgressiveSlider
                id="m2-t2"
                label={tr.m2T2}
                value={params.t2}
                min={1}
                max={6}
                step={0.5}
                unit={tr.secUnit}
                onChange={(val) => setParams((p) => ({ ...p, t2: val }))}
              />
              <ProgressiveSlider
                id="m2-t3"
                label={tr.m2T3}
                value={params.t3}
                min={1}
                max={5}
                step={0.5}
                unit={tr.secUnit}
                onChange={(val) => setParams((p) => ({ ...p, t3: val }))}
              />
            </>
          )}

          {/* Time Scrubber */}
          <div className="pt-1 border-t border-sky-100">
            <ProgressiveSlider
              id="m2-time"
              label={tr.timeLabel}
              value={time}
              min={0}
              max={totalTime}
              step={0.05}
              unit={tr.secUnit}
              formatValue={(val) => val.toFixed(2)}
              onChange={(val) => {
                setIsPlaying(false);
                setTime(val);
              }}
            />
          </div>
        </div>

        {/* Geometric Area Breakdown Toggle */}
        <label className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 cursor-pointer select-none">
          <span className="inline-flex items-center gap-2 text-xs font-bold text-emerald-950">
            <Layers className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{tr.m2AreaBreakdownToggle}</span>
          </span>
          <input
            type="checkbox"
            checked={showAreaBreakdown}
            onChange={(e) => setShowAreaBreakdown(e.target.checked)}
            className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
          />
        </label>

        {/* Playback Controls */}
        <div className="flex items-center gap-2 mt-auto pt-1">
          <button
            type="button"
            onClick={() => {
              if (!isPlaying && time >= totalTime - 0.05) setTime(0);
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

          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setTime(0);
            }}
            className="p-2.5 rounded-xl bg-slate-50 hover:bg-sky-50 border border-sky-200 text-slate-700 cursor-pointer"
            title="t = 0"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* CENTER CANVAS STAGE (3-Tier Synchronized View — Strictly Contained in Frame) */}
      <section className="flex-1 min-w-0 w-full lg:sticky lg:top-[68px] bg-white/95 backdrop-blur-sm border border-sky-200 rounded-2xl shadow-sm p-3 flex flex-col">
        <div className="flex items-center justify-between gap-2 px-1 pb-2">
          <span className="text-[13px] font-extrabold text-slate-950">{tr.m2Title}</span>
          <span className="text-xs font-bold text-emerald-700">{tr.m2DragHint}</span>
        </div>
        <div
          ref={containerRef}
          className="h-[540px] lg:h-[calc(100vh-146px)] lg:min-h-[510px] lg:max-h-[640px] w-full rounded-xl overflow-hidden border border-sky-200 relative select-none cursor-crosshair"
          onPointerDown={(e) => {
            (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
            scrubFromPlotPointer(e.clientX, e.clientY, true);
          }}
          onPointerMove={(e) => {
            if (dragModeRef.current === 'none') return;
            scrubFromPlotPointer(e.clientX, e.clientY, false);
          }}
          onPointerUp={() => {
            dragModeRef.current = 'none';
          }}
          onPointerCancel={() => {
            dragModeRef.current = 'none';
          }}
        >
          <canvas ref={canvasRef} className="w-full h-full block" />
        </div>
      </section>

      {/* RIGHT TELEMETRY PANEL (330px) */}
      <aside className="w-full lg:w-[330px] shrink-0 bg-white/95 backdrop-blur-sm border border-sky-200 rounded-2xl shadow-sm p-4 flex flex-col gap-3.5">
        <div className="border-b border-sky-100 pb-3">
          <h2 className="text-[15px] font-extrabold text-slate-950">{tr.m2TelemetryTitle}</h2>
          <p className="font-mono-num text-xs text-slate-500 mt-0.5">
            t = {fmtNum(instant.t, 2)} s / {fmtNum(instant.totalTime, 1)} s
          </p>
        </div>

        {/* Card 1: s-t Tangent Slope = Velocity */}
        <div className="p-3.5 rounded-xl bg-sky-50/80 border border-sky-200 space-y-1.5">
          <div className="text-xs font-extrabold text-sky-950">{tr.m2StSlopeCard}</div>
          <div className="flex items-baseline justify-between">
            <span className="font-mono-num text-xs font-bold text-slate-600">v = ds / dt</span>
            <span className="font-mono-num text-lg font-extrabold text-emerald-700">
              {fmtNum(instant.v, 2)} m/s
            </span>
          </div>
          <div className="text-[11.5px] font-semibold text-sky-800 pt-1 border-t border-sky-200/70">
            {curveShapeText}
          </div>
        </div>

        {/* Card 2: v-t Slope = Acceleration */}
        <div className="p-3.5 rounded-xl bg-sky-50/80 border border-sky-200 space-y-1.5">
          <div className="text-xs font-extrabold text-sky-950">{tr.m2VtSlopeCard}</div>
          <div className="flex items-baseline justify-between">
            <span className="font-mono-num text-xs font-bold text-slate-600">a = Δv / Δt</span>
            <span
              className={`font-mono-num text-lg font-extrabold ${
                instant.a > 0
                  ? 'text-sky-700'
                  : instant.a < 0
                    ? 'text-rose-600'
                    : 'text-slate-700'
              }`}
            >
              {fmtSigned(instant.a, 2)} m/s²
            </span>
          </div>
        </div>

        {/* Card 3: Geometric Area Breakdown = Displacement */}
        <div className="p-3.5 rounded-xl bg-emerald-50/85 border border-emerald-300 space-y-2.5 flex-1 flex flex-col">
          <div className="text-xs font-extrabold text-emerald-950">{tr.m2AreaCard}</div>

          <div className="space-y-2 flex-1">
            {instant.areas.map((seg) => (
              <div
                key={seg.id}
                className="p-2.5 rounded-lg bg-white/90 border border-emerald-200/80 space-y-0.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11.5px] font-bold text-slate-900">
                    {lang === 'bn' ? seg.labelBn : seg.labelEn}
                  </span>
                  <span className="font-mono-num text-xs font-extrabold text-emerald-700">
                    {fmtNum(seg.area, 2)} m
                  </span>
                </div>
                <div className="font-mono-num text-[11px] text-slate-500">{seg.formula}</div>
              </div>
            ))}
          </div>

          <div className="pt-2.5 border-t border-emerald-300 space-y-1">
            <div className="text-[11.5px] font-bold text-emerald-900">{tr.m2TotalAreaLabel}</div>
            <div className="flex items-baseline justify-between font-mono-num">
              <span className="text-xs font-bold text-slate-700">
                Σ Area = s({fmtNum(instant.t, 2)}s)
              </span>
              <span className="text-lg font-extrabold text-emerald-700">
                {fmtNum(instant.totalArea, 2)} m
              </span>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
};
