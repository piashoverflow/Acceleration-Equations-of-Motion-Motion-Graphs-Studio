import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Gauge,
  RotateCcw,
  AlertTriangle,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { Language, Module3Scenario } from '../types/simulation';
import { fmtNum, fmtSigned, getT } from '../i18n/translations';
import { evaluateBrakingAtTime, solveBraking, solveChase } from '../utils/physics';
import {
  drawCalibratedRoad,
  drawRoundedRect,
  drawScientificVehicle,
  drawVectorArrow,
  niceStep,
  prepareHiDPICanvas,
} from '../utils/canvasHelpers';
import { ProgressiveSlider } from './ProgressiveSlider';

interface Module3LabProps {
  lang: Language;
  resetSignal: number;
}

export const Module3Lab: React.FC<Module3LabProps> = ({ lang, resetSignal }) => {
  const tr = getT(lang);

  const [scenario, setScenario] = useState<Module3Scenario>('chase');

  // Scenario A: Two-Body Chase state
  const [d0, setD0] = useState<number>(36);
  const [vB, setVB] = useState<number>(12);
  const [uA, setUA] = useState<number>(0);
  const [aA, setAA] = useState<number>(4);
  const [chaseTime, setChaseTime] = useState<number>(8.2);

  // Scenario B: Braking Distance state
  const [uBrake, setUBrake] = useState<number>(20);
  const [tReact, setTReact] = useState<number>(0.8);
  const [aBrake, setABrake] = useState<number>(5.0);
  const [dObs, setDObs] = useState<number>(75);
  const [brakeTime, setBrakeTime] = useState<number>(4.8);

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [slowMo, setSlowMo] = useState<boolean>(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const isScrubbingRef = useRef<boolean>(false);
  const scrubPlotRef = useRef<{ x: number; y: number; w: number; h: number; maxT: number }>({
    x: 0,
    y: 0,
    w: 1,
    h: 1,
    maxT: 12,
  });

  useEffect(() => {
    if (resetSignal > 0) {
      setIsPlaying(false);
      setSlowMo(false);
      setD0(36);
      setVB(12);
      setUA(0);
      setAA(4);
      setChaseTime(8.2);
      setUBrake(20);
      setTReact(0.8);
      setABrake(5.0);
      setDObs(75);
      setBrakeTime(4.8);
    }
  }, [resetSignal]);

  const chaseSol = useMemo(() => solveChase(d0, vB, uA, aA), [d0, vB, uA, aA]);
  const brakeSol = useMemo(
    () => solveBraking(uBrake, tReact, aBrake, dObs),
    [uBrake, tReact, aBrake, dObs]
  );

  const maxBrakeTime = useMemo(
    () => Math.max(2, Number((brakeSol.impactTime ?? brakeSol.tStop).toFixed(2)) + 0.5),
    [brakeSol]
  );

  useEffect(() => {
    if (chaseTime > chaseSol.maxTime) setChaseTime(chaseSol.maxTime);
  }, [chaseSol.maxTime, chaseTime]);

  useEffect(() => {
    if (brakeTime > maxBrakeTime) setBrakeTime(maxBrakeTime);
  }, [maxBrakeTime, brakeTime]);

  const brakeNow = useMemo(
    () => evaluateBrakingAtTime(brakeSol, brakeTime),
    [brakeSol, brakeTime]
  );

  // Instantaneous Chase Values
  const sANow = uA * chaseTime + 0.5 * aA * chaseTime * chaseTime;
  const vANow = uA + aA * chaseTime;
  const sBNow = d0 + vB * chaseTime;
  const gapNow = sBNow - sANow;

  // Playback Loop
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const rate = slowMo ? 0.25 : 1.0;

      if (scenario === 'chase') {
        setChaseTime((prev) => {
          const next = prev + dt * rate;
          if (next >= chaseSol.maxTime) {
            setIsPlaying(false);
            return chaseSol.maxTime;
          }
          return next;
        });
      } else {
        const stopAt = brakeSol.impactTime ?? brakeSol.tStop;
        setBrakeTime((prev) => {
          const next = prev + dt * rate;
          if (next >= stopAt) {
            setIsPlaying(false);
            return stopAt;
          }
          return next;
        });
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, slowMo, scenario, chaseSol.maxTime, brakeSol.impactTime, brakeSol.tStop]);

  // Ref for Canvas renderer
  const drawRef = useRef({
    scenario,
    lang,
    d0,
    vB,
    uA,
    aA,
    chaseTime,
    chaseSol,
    brakeSol,
    brakeNow,
    brakeTime,
    maxBrakeTime,
  });
  drawRef.current = {
    scenario,
    lang,
    d0,
    vB,
    uA,
    aA,
    chaseTime,
    chaseSol,
    brakeSol,
    brakeNow,
    brakeTime,
    maxBrakeTime,
  };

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

      const st = drawRef.current;
      const labels = getT(st.lang);

      ctx.fillStyle = '#f8fcff';
      ctx.fillRect(0, 0, width, height);

      if (st.scenario === 'chase') {
        // ============================================================
        // SCENARIO A: TWO-BODY CHASE (Dual-Lane Highway + s-t Curves)
        // ============================================================
        const pad = 16;
        const topH = Math.round(height * 0.44);
        const botY = topH + 14;
        const botH = height - botY - 12;

        // Top Card: Dual-Lane Highway
        drawRoundedRect(ctx, pad, 10, width - pad * 2, topH - 10, 12);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = '#bae6fd';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // Header
        ctx.font = '800 13px "Plus Jakarta Sans", "Hind Siliguri", sans-serif';
        ctx.fillStyle = '#020617';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(labels.m3ScenarioA, pad + 14, 18);

        const curSA = st.uA * st.chaseTime + 0.5 * st.aA * st.chaseTime * st.chaseTime;
        const curSB = st.d0 + st.vB * st.chaseTime;
        const curGap = curSB - curSA;

        // Bold Live Legend on top right
        ctx.font = '800 12.5px "IBM Plex Mono", monospace';
        ctx.textAlign = 'right';
        ctx.fillStyle = '#b91c1c';
        ctx.fillText(
          `A: ${fmtNum(curSA, 1)}m  |  B: ${fmtNum(curSB, 1)}m  |  t=${fmtNum(st.chaseTime, 2)}s`,
          width - pad - 14,
          19
        );

        const roadL = pad + 26;
        const roadR = width - pad - 26;
        const roadW = roadR - roadL;
        const minM = curSA < -0.01 ? Math.floor(curSA / 20) * 20 : 0;
        const maxM = Math.max(100, Math.ceil((st.chaseSol.maxDist * 1.05) / 20) * 20);
        const mapRoadX = (m: number) => roadL + ((m - minM) / (maxM - minM)) * roadW;

        const laneTopY = Math.round(topH * 0.42);
        const roadTotalH = 92;

        // Draw wide dual-lane asphalt deck
        drawRoundedRect(ctx, roadL, laneTopY, roadW, roadTotalH, 10);
        const rGrad = ctx.createLinearGradient(0, laneTopY, 0, laneTopY + roadTotalH);
        rGrad.addColorStop(0, '#334155');
        rGrad.addColorStop(1, '#1e293b');
        ctx.fillStyle = rGrad;
        ctx.fill();

        // Center divider dashed line between Lane A and Lane B
        ctx.save();
        ctx.setLineDash([12, 10]);
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.78)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(roadL + 10, laneTopY + roadTotalH / 2);
        ctx.lineTo(roadR - 10, laneTopY + roadTotalH / 2);
        ctx.stroke();
        ctx.restore();

        // Bold calibrated ticks under dual-lane highway
        const rTick = niceStep(maxM - minM, 8);
        ctx.font = '700 11.5px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        for (let m = Math.ceil(minM / rTick) * rTick; m <= maxM + 1e-6; m += rTick) {
          const px = mapRoadX(m);
          ctx.strokeStyle = m === 0 ? '#059669' : '#475569';
          ctx.lineWidth = m === 0 ? 2.2 : 1.2;
          ctx.beginPath();
          ctx.moveTo(px, laneTopY + roadTotalH);
          ctx.lineTo(px, laneTopY + roadTotalH + 5);
          ctx.stroke();
          ctx.fillStyle = '#0f172a';
          ctx.fillText(`${Math.round(m)}m`, px, laneTopY + roadTotalH + 7);
        }

        // Mark algebraic meeting locations on road
        const meetings = [
          st.chaseSol.t1 !== null && st.chaseSol.s1 !== null
            ? { t: st.chaseSol.t1, s: st.chaseSol.s1, idx: 1 }
            : null,
          st.chaseSol.t2 !== null && st.chaseSol.s2 !== null
            ? { t: st.chaseSol.t2, s: st.chaseSol.s2, idx: 2 }
            : null,
        ].filter(Boolean) as { t: number; s: number; idx: number }[];

        for (const mt of meetings) {
          const mx = mapRoadX(mt.s);
          if (mx >= roadL && mx <= roadR) {
            ctx.save();
            ctx.strokeStyle = '#d97706';
            ctx.setLineDash([4, 3]);
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.moveTo(mx, laneTopY - 12);
            ctx.lineTo(mx, laneTopY + roadTotalH + 2);
            ctx.stroke();
            ctx.restore();

            ctx.font = '800 11px "IBM Plex Mono", monospace';
            ctx.fillStyle = '#92400e';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillText(`M${mt.idx}: ${fmtNum(mt.s, 1)}m`, mx, laneTopY - 14);
          }
        }

        const xA = Math.max(roadL + 22, Math.min(roadR - 22, mapRoadX(curSA)));
        const xB = Math.max(roadL + 22, Math.min(roadR - 22, mapRoadX(curSB)));

        // Separation gap bracket Δx(t) above highway
        const bracketY = laneTopY - 26;
        const nearMeet = Math.abs(curGap) < Math.max(2.2, (maxM - minM) * 0.015);
        if (!nearMeet && Math.abs(xB - xA) > 8) {
          ctx.save();
          ctx.strokeStyle = curGap >= 0 ? '#0284c7' : '#059669';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(xA, bracketY + 6);
          ctx.lineTo(xA, bracketY);
          ctx.lineTo(xB, bracketY);
          ctx.lineTo(xB, bracketY + 6);
          ctx.stroke();

          const midGapX = (xA + xB) / 2;
          const gapText =
            curGap >= 0
              ? `${labels.m3GapLabel} = ${fmtNum(curGap, 1)} m`
              : `${labels.m3Overtook}: +${fmtNum(Math.abs(curGap), 1)} m`;
          ctx.font = '800 11.5px "IBM Plex Mono", "Plus Jakarta Sans", monospace';
          const tw = ctx.measureText(gapText).width + 14;
          drawRoundedRect(ctx, midGapX - tw / 2, bracketY - 20, tw, 19, 5);
          ctx.fillStyle = curGap >= 0 ? '#f0f9ff' : '#ecfdf5';
          ctx.fill();
          ctx.strokeStyle = curGap >= 0 ? '#38bdf8' : '#10b981';
          ctx.lineWidth = 1.4;
          ctx.stroke();
          ctx.fillStyle = curGap >= 0 ? '#0369a1' : '#047857';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(gapText, midGapX, bracketY - 10.5);
          ctx.restore();
        }

        // Draw Bigger Crimson Red Car A (Top Lane, Chaser)
        drawScientificVehicle(ctx, {
          x: xA,
          y: laneTopY + 39,
          scale: 1.02,
          bodyColor: '#dc2626',
          accentColor: '#f87171',
          darkColor: '#7f1d1d',
          wheelAngle: curSA * 0.45,
          braking: st.aA < -0.05 && st.uA + st.aA * st.chaseTime > 0,
          label: 'A',
          facingLeft: st.uA + st.aA * st.chaseTime < -0.1,
        });

        // Draw Bigger Metallic Golden Car B (Bottom Lane, Lead Target)
        drawScientificVehicle(ctx, {
          x: xB,
          y: laneTopY + 84,
          scale: 1.02,
          bodyColor: '#d97706',
          accentColor: '#fde047',
          darkColor: '#92400e',
          wheelAngle: curSB * 0.45,
          label: 'B',
        });

        // Glowing Catch-Up / Meeting Flash when aligned!
        if (nearMeet && st.chaseTime > 0.05) {
          const fx = (xA + xB) / 2;
          const fy = laneTopY + roadTotalH / 2;
          const flashGrad = ctx.createRadialGradient(fx, fy, 4, fx, fy, 46);
          flashGrad.addColorStop(0, 'rgba(250, 204, 21, 0.85)');
          flashGrad.addColorStop(0.5, 'rgba(16, 185, 129, 0.35)');
          flashGrad.addColorStop(1, 'rgba(16, 185, 129, 0)');
          ctx.fillStyle = flashGrad;
          ctx.beginPath();
          ctx.arc(fx, fy, 46, 0, Math.PI * 2);
          ctx.fill();

          const fText = `★ ${labels.m3CatchFlash}`;
          ctx.font = '800 12.5px "Plus Jakarta Sans", "Hind Siliguri", sans-serif';
          const fw = ctx.measureText(fText).width + 18;
          drawRoundedRect(ctx, fx - fw / 2, laneTopY - 40, fw, 24, 6);
          ctx.fillStyle = '#fef3c7';
          ctx.fill();
          ctx.strokeStyle = '#d97706';
          ctx.lineWidth = 1.8;
          ctx.stroke();
          ctx.fillStyle = '#78350f';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(fText, fx, laneTopY - 28);
        }

        // ---- BOTTOM HALF: OVERLAPPING s-t CURVES & INTERSECTIONS ----
        drawRoundedRect(ctx, pad, botY, width - pad * 2, botH, 12);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = '#7dd3fc';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.font = '800 13px "Plus Jakarta Sans", "Hind Siliguri", sans-serif';
        ctx.fillStyle = '#020617';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(labels.m3ChaseGraphTitle, pad + 14, botY + 11);

        // Bold Legend for curves (Red Car A vs Gold Car B)
        ctx.font = '800 12px "Plus Jakarta Sans", "Hind Siliguri", sans-serif';
        ctx.textAlign = 'right';
        const bLeg = `━ ${labels.m3TargetB}`;
        const bLegW = ctx.measureText(bLeg).width;
        ctx.fillStyle = '#b45309';
        ctx.fillText(bLeg, width - pad - 14, botY + 12);
        ctx.fillStyle = '#dc2626';
        ctx.fillText(`━ ${labels.m3ChaserA}`, width - pad - 14 - bLegW - 18, botY + 12);

        const gPlot = {
          x: pad + 56,
          y: botY + 42,
          w: width - pad * 2 - 76,
          h: Math.max(120, botH - 78),
        };
        const tMax = st.chaseSol.maxTime;
        const sMinG = curSA < -0.01 ? Math.floor((curSA - 10) / 20) * 20 : 0;
        const sMaxG = Math.max(60, Math.ceil((st.chaseSol.maxDist * 1.1) / 20) * 20);
        scrubPlotRef.current = { ...gPlot, maxT: tMax };

        const gMapX = (ti: number) => gPlot.x + (ti / tMax) * gPlot.w;
        const gMapY = (si: number) =>
          gPlot.y + gPlot.h - ((si - sMinG) / (sMaxG - sMinG)) * gPlot.h;

        // Grid & Bold Axes
        const ySt = niceStep(sMaxG - sMinG, 5);
        const tSt = niceStep(tMax, 6);
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 1.1;
        ctx.font = '700 11.5px "IBM Plex Mono", monospace';
        ctx.fillStyle = '#0f172a';

        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        for (let yv = Math.ceil(sMinG / ySt) * ySt; yv <= sMaxG + 1e-6; yv += ySt) {
          const py = gMapY(yv);
          ctx.beginPath();
          ctx.moveTo(gPlot.x, py);
          ctx.lineTo(gPlot.x + gPlot.w, py);
          ctx.stroke();
          ctx.fillText(`${Math.round(yv)}m`, gPlot.x - 7, py);
        }

        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        for (let tv = 0; tv <= tMax + 1e-6; tv += tSt) {
          const px = gMapX(tv);
          ctx.beginPath();
          ctx.moveTo(px, gPlot.y);
          ctx.lineTo(px, gPlot.y + gPlot.h);
          ctx.stroke();
          ctx.fillText(`${tv}s`, px, gPlot.y + gPlot.h + 6);
        }

        const zeroYG = gMapY(0);
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(gPlot.x, gPlot.y);
        ctx.lineTo(gPlot.x, gPlot.y + gPlot.h);
        ctx.moveTo(gPlot.x, zeroYG);
        ctx.lineTo(gPlot.x + gPlot.w, zeroYG);
        ctx.stroke();

        // Clip curves to plot area
        ctx.save();
        ctx.beginPath();
        ctx.rect(gPlot.x, gPlot.y, gPlot.w, gPlot.h);
        ctx.clip();

        // Plot Target B line: s_B(t) = d0 + vB * t (Golden Amber)
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(gMapX(0), gMapY(st.d0));
        ctx.lineTo(gMapX(tMax), gMapY(st.d0 + st.vB * tMax));
        ctx.stroke();

        // Plot Chaser A curve: s_A(t) = uA * t + 0.5 * aA * t^2 (Crimson Red)
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        for (let i = 0; i <= 140; i++) {
          const ti = (i / 140) * tMax;
          const si = st.uA * ti + 0.5 * st.aA * ti * ti;
          const px = gMapX(ti);
          const py = gMapY(si);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();

        // Vertical time scrubber line
        const curGX = gMapX(st.chaseTime);
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.4)';
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(curGX, gPlot.y);
        ctx.lineTo(curGX, gPlot.y + gPlot.h);
        ctx.stroke();
        ctx.setLineDash([]);

        // Highlight exact intersection point(s)
        for (const mt of meetings) {
          if (mt.t <= tMax + 0.01) {
            const ix = gMapX(mt.t);
            const iy = gMapY(mt.s);

            ctx.beginPath();
            ctx.arc(ix, iy, 11, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(245, 158, 11, 0.28)';
            ctx.fill();

            ctx.beginPath();
            ctx.arc(ix, iy, 6, 0, Math.PI * 2);
            ctx.fillStyle = '#059669';
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2;
            ctx.stroke();

            const tag = `(${fmtNum(mt.t, 2)}s, ${fmtNum(mt.s, 1)}m)`;
            ctx.font = '800 11.5px "IBM Plex Mono", monospace';
            const tw = ctx.measureText(tag).width + 12;
            const boxX = Math.min(gPlot.x + gPlot.w - tw - 4, Math.max(gPlot.x + 4, ix - tw / 2));
            const boxY = Math.max(gPlot.y + 4, iy - 30);
            drawRoundedRect(ctx, boxX, boxY, tw, 20, 5);
            ctx.fillStyle = '#ecfdf5';
            ctx.fill();
            ctx.strokeStyle = '#059669';
            ctx.lineWidth = 1.4;
            ctx.stroke();
            ctx.fillStyle = '#065f46';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(tag, boxX + tw / 2, boxY + 10);
          }
        }

        // Current dots on both curves
        ctx.beginPath();
        ctx.arc(curGX, gMapY(curSA), 5.5, 0, Math.PI * 2);
        ctx.fillStyle = '#dc2626';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.8;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(curGX, gMapY(curSB), 5.5, 0, Math.PI * 2);
        ctx.fillStyle = '#d97706';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.8;
        ctx.stroke();

        ctx.restore();
      } else {
        // ============================================================
        // SCENARIO B: REACTION TIME & BRAKING DISTANCE WORKBENCH
        // ============================================================
        const pad = 16;
        const topH = Math.round(height * 0.48);
        const botY = topH + 14;
        const botH = height - botY - 12;
        const sol = st.brakeSol;
        const now = st.brakeNow;

        // Top Card: Hazard Road with Amber Reaction Zone + Rose Braking Zone
        drawRoundedRect(ctx, pad, 10, width - pad * 2, topH - 10, 12);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = '#7dd3fc';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.font = '800 13px "Plus Jakarta Sans", "Hind Siliguri", sans-serif';
        ctx.fillStyle = '#020617';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(labels.m3ScenarioB, pad + 14, 18);

        // Bold Status label on top right
        const phaseLabel =
          now.phase === 'impact'
            ? `▲ ${labels.m3PhaseImpact}`
            : now.phase === 'stopped'
              ? `✓ ${labels.m3PhaseStopped}`
              : now.phase === 'brake'
                ? `▼ ${labels.m3PhaseBrake}`
                : `● ${labels.m3PhaseReact}`;
        const phaseCol =
          now.phase === 'impact'
            ? '#dc2626'
            : now.phase === 'stopped'
              ? '#059669'
              : now.phase === 'brake'
                ? '#b91c1c'
                : '#b45309';

        ctx.font = '800 12.5px "IBM Plex Mono", "Hind Siliguri", sans-serif';
        ctx.fillStyle = phaseCol;
        ctx.textAlign = 'right';
        ctx.fillText(
          `${phaseLabel}  |  t=${fmtNum(now.tClamped, 2)}s  |  v=${fmtNum(now.v, 1)} m/s`,
          width - pad - 14,
          18
        );

        const roadL = pad + 26;
        const roadR = width - pad - 26;
        const roadW = roadR - roadL;
        const roadY = Math.round(topH * 0.56);
        const roadH = 38;
        const maxTrack = Math.max(100, Math.ceil((Math.max(sol.dObs, sol.sTotal) * 1.15) / 20) * 20);
        const mapRX = (m: number) => roadL + (m / maxTrack) * roadW;

        drawCalibratedRoad(ctx, roadL, roadR, roadY, roadH, 0, maxTrack, niceStep(maxTrack, 8));

        // Zone overlays directly on road + brackets underneath
        const x0 = mapRX(0);
        const xS1 = Math.min(roadR, mapRX(sol.s1));
        const xS2 = Math.min(roadR, mapRX(sol.sTotal));
        const xObs = Math.min(roadR - 6, mapRX(sol.dObs));

        // Amber Reaction Zone (0 -> s1)
        ctx.fillStyle = 'rgba(245, 158, 11, 0.40)';
        ctx.fillRect(x0, roadY + 3, Math.max(0, xS1 - x0), roadH - 6);

        // Rose Braking Zone (s1 -> sTotal)
        ctx.fillStyle = 'rgba(244, 63, 94, 0.40)';
        ctx.fillRect(xS1, roadY + 3, Math.max(0, xS2 - xS1), roadH - 6);

        // Safe clearance strip (sTotal -> dObs) if safe
        if (sol.isSafe && xObs > xS2) {
          ctx.fillStyle = 'rgba(16, 185, 129, 0.30)';
          ctx.fillRect(xS2, roadY + 3, xObs - xS2, roadH - 6);
        }

        // Zone dimension brackets under road ticks
        const zBandY = roadY + roadH + 26;
        const drawZoneBar = (
          xa: number,
          xb: number,
          fill: string,
          stroke: string,
          txtCol: string,
          text: string
        ) => {
          const bw = xb - xa;
          if (bw < 3) return;
          drawRoundedRect(ctx, xa + 1, zBandY, Math.max(2, bw - 2), 24, 5);
          ctx.fillStyle = fill;
          ctx.fill();
          ctx.strokeStyle = stroke;
          ctx.lineWidth = 1.5;
          ctx.stroke();
          if (bw > 48) {
            ctx.font = '800 11.5px "IBM Plex Mono", monospace';
            ctx.fillStyle = txtCol;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(text, (xa + xb) / 2, zBandY + 12);
          }
        };

        drawZoneBar(
          x0,
          xS1,
          '#fef3c7',
          '#d97706',
          '#78350f',
          `s₁=${fmtNum(sol.s1, 1)}m`
        );
        drawZoneBar(
          xS1,
          xS2,
          '#ffe4e6',
          '#e11d48',
          '#881337',
          `s₂=${fmtNum(sol.s2, 1)}m`
        );

        // Draw Hazard Obstacle Barrier at dObs
        ctx.save();
        drawRoundedRect(ctx, xObs - 7, roadY - 26, 14, 34, 3);
        ctx.fillStyle = '#e11d48';
        ctx.fill();
        ctx.strokeStyle = '#881337';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        // Hazard stripes
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(xObs - 5, roadY - 20, 10, 5);
        ctx.fillRect(xObs - 5, roadY - 10, 10, 5);
        ctx.font = '800 11.5px "Plus Jakarta Sans", "Hind Siliguri", sans-serif';
        ctx.fillStyle = '#9f1239';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(`${labels.m3ObstacleLabel} (${fmtNum(sol.dObs, 0)}m)`, xObs, roadY - 30);
        ctx.restore();

        // Draw Bigger Crimson Red Braking Vehicle
        const carX = Math.max(roadL + 22, Math.min(roadR - 22, mapRX(now.s)));
        drawScientificVehicle(ctx, {
          x: carX,
          y: roadY + 9,
          scale: 1.18,
          bodyColor: '#dc2626',
          accentColor: '#f87171',
          darkColor: '#7f1d1d',
          wheelAngle: now.s * 0.45,
          braking: now.phase === 'brake' || now.phase === 'impact',
        });

        // Velocity & Braking vectors
        if (now.v > 0.1) {
          const lenV = Math.min(90, Math.max(24, now.v * 2.4));
          drawVectorArrow(
            ctx,
            carX,
            roadY - 46,
            carX + lenV,
            roadY - 46,
            now.phase === 'react' ? '#d97706' : '#059669',
            `v=${fmtNum(now.v, 1)}`,
            3
          );
        }
        if (now.a < -0.1) {
          const lenA = Math.min(78, Math.max(24, Math.abs(now.a) * 8));
          drawVectorArrow(
            ctx,
            carX,
            roadY - 74,
            carX - lenA,
            roadY - 74,
            '#dc2626',
            `a=${fmtSigned(now.a, 1)}`,
            2.8
          );
        }

        // Impact flash burst if collision reached
        if (now.phase === 'impact') {
          const impGrad = ctx.createRadialGradient(xObs, roadY - 8, 4, xObs, roadY - 8, 36);
          impGrad.addColorStop(0, 'rgba(244, 63, 94, 0.85)');
          impGrad.addColorStop(0.6, 'rgba(251, 191, 36, 0.45)');
          impGrad.addColorStop(1, 'rgba(244, 63, 94, 0)');
          ctx.fillStyle = impGrad;
          ctx.beginPath();
          ctx.arc(xObs, roadY - 8, 36, 0, Math.PI * 2);
          ctx.fill();
        }

        // ---- BOTTOM HALF: SIDE-BY-SIDE v-t STOPPING PROFILE & s2 vs u PARABOLA ----
        const gap = 12;
        const halfW = (width - pad * 2 - gap) / 2;
        const leftCard = { x: pad, y: botY, w: halfW, h: botH };
        const rightCard = { x: pad + halfW + gap, y: botY, w: halfW, h: botH };

        for (const c of [leftCard, rightCard]) {
          drawRoundedRect(ctx, c.x, c.y, c.w, c.h, 12);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.strokeStyle = '#7dd3fc';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }

        // BOTTOM-LEFT: v-t Stopping Profile (Amber Rect + Rose Triangle)
        ctx.font = '800 12.5px "Plus Jakarta Sans", "Hind Siliguri", sans-serif';
        ctx.fillStyle = '#020617';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(labels.m3VtStopTitle, leftCard.x + 12, leftCard.y + 11);

        const vtP = {
          x: leftCard.x + 48,
          y: leftCard.y + 38,
          w: Math.max(60, leftCard.w - 64),
          h: Math.max(80, leftCard.h - 70),
        };
        const tMaxB = Math.max(sol.tStop * 1.12, st.maxBrakeTime);
        const vMaxB = Math.max(10, Math.ceil((sol.u * 1.2) / 5) * 5);
        scrubPlotRef.current = { ...vtP, maxT: tMaxB };

        const bMapX = (ti: number) => vtP.x + (ti / tMaxB) * vtP.w;
        const bMapY = (vi: number) => vtP.y + vtP.h - (vi / vMaxB) * vtP.h;

        // Grid
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 1.1;
        ctx.font = '700 11px "IBM Plex Mono", monospace';
        ctx.fillStyle = '#0f172a';
        const vStepB = niceStep(vMaxB, 4);
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        for (let vv = 0; vv <= vMaxB + 1e-6; vv += vStepB) {
          const py = bMapY(vv);
          ctx.beginPath();
          ctx.moveTo(vtP.x, py);
          ctx.lineTo(vtP.x + vtP.w, py);
          ctx.stroke();
          ctx.fillText(`${Math.round(vv)}`, vtP.x - 6, py);
        }
        const tStepB = niceStep(tMaxB, 5);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        for (let tv = 0; tv <= tMaxB + 1e-6; tv += tStepB) {
          const px = bMapX(tv);
          ctx.beginPath();
          ctx.moveTo(px, vtP.y);
          ctx.lineTo(px, vtP.y + vtP.h);
          ctx.stroke();
          ctx.fillText(`${fmtNum(tv, 1)}s`, px, vtP.y + vtP.h + 6);
        }

        // Amber Reaction Rectangle (0 -> tr)
        ctx.fillStyle = 'rgba(245, 158, 11, 0.30)';
        ctx.fillRect(bMapX(0), bMapY(sol.u), bMapX(sol.tr) - bMapX(0), vtP.y + vtP.h - bMapY(sol.u));

        // Rose Braking Triangle (tr -> tStop)
        ctx.fillStyle = 'rgba(244, 63, 94, 0.28)';
        ctx.beginPath();
        ctx.moveTo(bMapX(sol.tr), vtP.y + vtP.h);
        ctx.lineTo(bMapX(sol.tr), bMapY(sol.u));
        ctx.lineTo(bMapX(sol.tStop), vtP.y + vtP.h);
        ctx.closePath();
        ctx.fill();

        // v(t) outline
        ctx.strokeStyle = '#020617';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(bMapX(0), bMapY(sol.u));
        ctx.lineTo(bMapX(sol.tr), bMapY(sol.u));
        ctx.lineTo(bMapX(sol.tStop), bMapY(0));
        ctx.stroke();

        // Axes
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(vtP.x, vtP.y);
        ctx.lineTo(vtP.x, vtP.y + vtP.h);
        ctx.lineTo(vtP.x + vtP.w, vtP.y + vtP.h);
        ctx.stroke();

        // Active cursor
        const curBX = bMapX(now.tClamped);
        ctx.strokeStyle = '#059669';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(curBX, vtP.y);
        ctx.lineTo(curBX, vtP.y + vtP.h);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.beginPath();
        ctx.arc(curBX, bMapY(now.v), 5.5, 0, Math.PI * 2);
        ctx.fillStyle = '#059669';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.8;
        ctx.stroke();

        // BOTTOM-RIGHT: Quadratic Scaling Curve s2 = u^2 / (2a) proving 2u => 4*s2
        ctx.font = '800 12.5px "Plus Jakarta Sans", "Hind Siliguri", sans-serif';
        ctx.fillStyle = '#020617';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(labels.m3QuadChartTitle, rightCard.x + 12, rightCard.y + 11);

        const qP = {
          x: rightCard.x + 52,
          y: rightCard.y + 38,
          w: Math.max(60, rightCard.w - 68),
          h: Math.max(80, rightCard.h - 70),
        };
        const uAxisMax = Math.max(40, sol.u * 2.15);
        const sAxisMax = Math.max(40, (uAxisMax * uAxisMax) / (2 * sol.aBrake) * 1.08);
        const qMapX = (ui: number) => qP.x + (ui / uAxisMax) * qP.w;
        const qMapY = (si: number) => qP.y + qP.h - (si / sAxisMax) * qP.h;

        // Grid
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 1.1;
        ctx.font = '700 11px "IBM Plex Mono", monospace';
        ctx.fillStyle = '#0f172a';
        const qYStep = niceStep(sAxisMax, 4);
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        for (let sv = 0; sv <= sAxisMax + 1e-6; sv += qYStep) {
          const py = qMapY(sv);
          ctx.beginPath();
          ctx.moveTo(qP.x, py);
          ctx.lineTo(qP.x + qP.w, py);
          ctx.stroke();
          ctx.fillText(`${Math.round(sv)}m`, qP.x - 6, py);
        }
        const qXStep = niceStep(uAxisMax, 4);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        for (let uv = 0; uv <= uAxisMax + 1e-6; uv += qXStep) {
          const px = qMapX(uv);
          ctx.beginPath();
          ctx.moveTo(px, qP.y);
          ctx.lineTo(px, qP.y + qP.h);
          ctx.stroke();
          ctx.fillText(`${Math.round(uv)}`, px, qP.y + qP.h + 6);
        }

        // Parabola curve s2 = u^2 / (2a)
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        for (let i = 0; i <= 80; i++) {
          const ui = (i / 80) * uAxisMax;
          const si = (ui * ui) / (2 * sol.aBrake);
          const px = qMapX(ui);
          const py = qMapY(si);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();

        // Axes
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(qP.x, qP.y);
        ctx.lineTo(qP.x, qP.y + qP.h);
        ctx.lineTo(qP.x + qP.w, qP.y + qP.h);
        ctx.stroke();

        // Point 1: Current (u, s2)
        const p1x = qMapX(sol.u);
        const p1y = qMapY(sol.s2);
        ctx.beginPath();
        ctx.arc(p1x, p1y, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = '#059669';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.8;
        ctx.stroke();

        ctx.font = '800 11px "IBM Plex Mono", monospace';
        ctx.fillStyle = '#047857';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText(`u=${fmtNum(sol.u, 0)} → ${fmtNum(sol.s2, 1)}m`, p1x + 6, p1y - 2);

        // Point 2: Doubled Speed (2u, 4*s2)
        const u2 = sol.u * 2;
        const s2_4x = sol.doubleSpeedS2;
        const p2x = qMapX(u2);
        const p2y = qMapY(s2_4x);
        ctx.save();
        ctx.strokeStyle = 'rgba(220, 38, 38, 0.5)';
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(p2x, qP.y + qP.h);
        ctx.lineTo(p2x, p2y);
        ctx.lineTo(qP.x, p2y);
        ctx.stroke();
        ctx.restore();

        ctx.beginPath();
        ctx.arc(p2x, p2y, 6, 0, Math.PI * 2);
        ctx.fillStyle = '#dc2626';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.8;
        ctx.stroke();

        ctx.fillStyle = '#b91c1c';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillText(`2u=${fmtNum(u2, 0)} → 4× (${fmtNum(s2_4x, 1)}m)`, p2x - 6, p2y - 3);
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
  }, [
    scenario,
    lang,
    d0,
    vB,
    uA,
    aA,
    chaseTime,
    chaseSol,
    brakeSol,
    brakeNow,
    brakeTime,
    maxBrakeTime,
  ]);

  const scrubPlotFromPointer = (clientX: number, clientY: number, isDown: boolean) => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const box = scrubPlotRef.current;

    if (isDown) {
      if (x >= box.x - 12 && x <= box.x + box.w + 12 && y >= box.y - 12 && y <= box.y + box.h + 24) {
        isScrubbingRef.current = true;
      } else {
        isScrubbingRef.current = false;
      }
    }
    if (!isScrubbingRef.current) return;
    const ratio = Math.max(0, Math.min(1, (x - box.x) / box.w));
    setIsPlaying(false);
    if (scenario === 'chase') {
      setChaseTime(Number((ratio * box.maxT).toFixed(2)));
    } else {
      setBrakeTime(Number((ratio * box.maxT).toFixed(2)));
    }
  };

  const applyChasePreset = (preset: 1 | 2 | 3) => {
    setIsPlaying(false);
    if (preset === 1) {
      setD0(36);
      setVB(12);
      setUA(0);
      setAA(4);
      setChaseTime(0);
    } else if (preset === 2) {
      setD0(24);
      setVB(10);
      setUA(24);
      setAA(-3);
      setChaseTime(0);
    } else {
      setD0(40);
      setVB(10);
      setUA(22);
      setAA(-3);
      setChaseTime(0);
    }
    requestAnimationFrame(() => setIsPlaying(true));
  };

  return (
    <div className="flex flex-col lg:flex-row gap-4 items-start">
      {/* LEFT VERTICAL SIDEBAR (340px) */}
      <aside className="w-full lg:w-[340px] shrink-0 bg-white/95 backdrop-blur-sm border border-sky-200 rounded-2xl shadow-sm p-4 flex flex-col gap-4">
        {/* Scenario Switcher */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-sky-100/80 border border-sky-200 rounded-xl">
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setScenario('chase');
            }}
            className={`py-2 px-2 rounded-lg text-xs font-extrabold transition-colors cursor-pointer ${
              scenario === 'chase'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-700 hover:bg-white/70'
            }`}
          >
            {tr.m3ScenarioA}
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setScenario('braking');
            }}
            className={`py-2 px-2 rounded-lg text-xs font-extrabold transition-colors cursor-pointer ${
              scenario === 'braking'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-700 hover:bg-white/70'
            }`}
          >
            {tr.m3ScenarioB}
          </button>
        </div>

        {scenario === 'chase' ? (
          <>
            {/* Chase Quick Presets */}
            <div className="space-y-1.5">
              <span className="text-xs font-bold text-slate-700">{tr.m3ChasePresets}</span>
              <div className="grid grid-cols-1 gap-1.5">
                <button
                  type="button"
                  onClick={() => applyChasePreset(1)}
                  className="px-3 py-2 rounded-xl bg-sky-50/70 hover:bg-sky-100 border border-sky-200 text-left text-xs font-bold text-slate-800 cursor-pointer"
                >
                  {tr.m3ChaseP1}
                </button>
                <button
                  type="button"
                  onClick={() => applyChasePreset(2)}
                  className="px-3 py-2 rounded-xl bg-sky-50/70 hover:bg-sky-100 border border-sky-200 text-left text-xs font-bold text-slate-800 cursor-pointer"
                >
                  {tr.m3ChaseP2}
                </button>
                <button
                  type="button"
                  onClick={() => applyChasePreset(3)}
                  className="px-3 py-2 rounded-xl bg-sky-50/70 hover:bg-sky-100 border border-sky-200 text-left text-xs font-bold text-slate-800 cursor-pointer"
                >
                  {tr.m3ChaseP3}
                </button>
              </div>
            </div>

            <div className="space-y-3.5">
              <ProgressiveSlider
                id="m3-d0"
                label={tr.m3HeadStart}
                value={d0}
                min={0}
                max={100}
                step={2}
                unit={tr.mUnit}
                onChange={setD0}
              />
              <ProgressiveSlider
                id="m3-vb"
                label={tr.m3TargetSpeed}
                value={vB}
                min={0}
                max={25}
                step={1}
                unit={tr.msUnit}
                onChange={setVB}
              />
              <ProgressiveSlider
                id="m3-ua"
                label={tr.m3ChaserInitVel}
                value={uA}
                min={0}
                max={30}
                step={1}
                unit={tr.msUnit}
                onChange={setUA}
              />
              <ProgressiveSlider
                id="m3-aa"
                label={tr.m3ChaserAcc}
                value={aA}
                min={-6}
                max={8}
                step={0.5}
                unit={tr.ms2Unit}
                formatValue={(v) => fmtSigned(v, 1)}
                onChange={setAA}
              />
              <div className="pt-1 border-t border-sky-100">
                <ProgressiveSlider
                  id="m3-ct"
                  label={tr.timeLabel}
                  value={chaseTime}
                  min={0}
                  max={chaseSol.maxTime}
                  step={0.05}
                  unit={tr.secUnit}
                  formatValue={(v) => v.toFixed(2)}
                  onChange={(val) => {
                    setIsPlaying(false);
                    setChaseTime(val);
                  }}
                />
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="space-y-3.5">
              <ProgressiveSlider
                id="m3-ub"
                label={tr.m3InitialSpeed}
                value={uBrake}
                min={5}
                max={40}
                step={1}
                unit={tr.msUnit}
                onChange={setUBrake}
              />
              <button
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setUBrake((prev) => (prev <= 20 ? prev * 2 : Math.max(10, Math.round(prev / 2))));
                  setBrakeTime(0);
                  requestAnimationFrame(() => setIsPlaying(true));
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-950 text-xs font-extrabold transition-colors cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5 text-amber-600" />
                <span>{tr.m3DoubleSpeedBtn}</span>
              </button>

              <ProgressiveSlider
                id="m3-tr"
                label={tr.m3ReactionTime}
                value={tReact}
                min={0.2}
                max={2.0}
                step={0.1}
                unit={tr.secUnit}
                formatValue={(v) => v.toFixed(1)}
                onChange={setTReact}
              />
              <ProgressiveSlider
                id="m3-ab"
                label={tr.m3BrakeDecel}
                value={aBrake}
                min={2}
                max={10}
                step={0.5}
                unit={tr.ms2Unit}
                formatValue={(v) => `-${v.toFixed(1)}`}
                onChange={setABrake}
              />
              <ProgressiveSlider
                id="m3-obs"
                label={tr.m3ObstacleDist}
                value={dObs}
                min={20}
                max={160}
                step={5}
                unit={tr.mUnit}
                onChange={setDObs}
              />
              <div className="pt-1 border-t border-sky-100">
                <ProgressiveSlider
                  id="m3-bt"
                  label={tr.timeLabel}
                  value={brakeTime}
                  min={0}
                  max={maxBrakeTime}
                  step={0.05}
                  unit={tr.secUnit}
                  formatValue={(v) => v.toFixed(2)}
                  onChange={(val) => {
                    setIsPlaying(false);
                    setBrakeTime(val);
                  }}
                />
              </div>
            </div>
          </>
        )}

        {/* Playback Controls */}
        <div className="flex items-center gap-2 mt-auto pt-2 border-t border-sky-100">
          <button
            type="button"
            onClick={() => {
              if (!isPlaying) {
                if (scenario === 'chase' && chaseTime >= chaseSol.maxTime - 0.05) setChaseTime(0);
                if (
                  scenario === 'braking' &&
                  brakeTime >= (brakeSol.impactTime ?? brakeSol.tStop) - 0.05
                ) {
                  setBrakeTime(0);
                }
              }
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
              if (scenario === 'chase') setChaseTime(0);
              else setBrakeTime(0);
            }}
            className="p-2.5 rounded-xl bg-slate-50 hover:bg-sky-50 border border-sky-200 text-slate-700 cursor-pointer"
            title="t = 0"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* CENTER CANVAS STAGE (Viewport-fitted Dual-Scenario Canvas) */}
      <section className="flex-1 min-w-0 w-full lg:sticky lg:top-[68px] bg-white/95 backdrop-blur-sm border border-sky-200 rounded-2xl shadow-sm p-3 flex flex-col">
        <div className="flex items-center justify-between gap-2 px-1 pb-2">
          <span className="text-[13px] font-extrabold text-slate-950">
            {scenario === 'chase' ? tr.m3ScenarioA : tr.m3ScenarioB}
          </span>
          <span className="text-xs font-bold text-emerald-700">{tr.m2DragHint}</span>
        </div>
        <div
          ref={containerRef}
          className="h-[550px] lg:h-[calc(100vh-146px)] lg:min-h-[520px] lg:max-h-[640px] w-full rounded-xl overflow-hidden border border-sky-200 relative select-none cursor-crosshair"
          onPointerDown={(e) => {
            (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
            scrubPlotFromPointer(e.clientX, e.clientY, true);
          }}
          onPointerMove={(e) => {
            if (!isScrubbingRef.current) return;
            scrubPlotFromPointer(e.clientX, e.clientY, false);
          }}
          onPointerUp={() => {
            isScrubbingRef.current = false;
          }}
          onPointerCancel={() => {
            isScrubbingRef.current = false;
          }}
        >
          <canvas ref={canvasRef} className="w-full h-full block" />
        </div>
      </section>

      {/* RIGHT TELEMETRY PANEL (330px) */}
      <aside className="w-full lg:w-[330px] shrink-0 bg-white/95 backdrop-blur-sm border border-sky-200 rounded-2xl shadow-sm p-4 flex flex-col gap-3.5">
        {scenario === 'chase' ? (
          <>
            <div className="border-b border-sky-100 pb-3">
              <h2 className="text-[15px] font-extrabold text-slate-950">{tr.m3AlgebraCard}</h2>
              <p className="font-mono-num text-[11.5px] text-slate-500 mt-1">
                {tr.m3EquationHeader}
              </p>
            </div>

            {/* Meeting Status Card */}
            <div
              className={`p-3.5 rounded-xl border space-y-2 ${
                chaseSol.meetingCount === 0
                  ? 'bg-rose-50/80 border-rose-200'
                  : 'bg-emerald-50/85 border-emerald-300'
              }`}
            >
              <div className="text-xs font-extrabold text-slate-950">
                {chaseSol.meetingCount === 0
                  ? tr.m3MeetingCount0
                  : chaseSol.meetingCount === 1
                    ? tr.m3MeetingCount1
                    : tr.m3MeetingCount2}
              </div>

              {chaseSol.t1 !== null && chaseSol.s1 !== null && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="p-2 rounded-lg bg-white/90 border border-emerald-200">
                    <div className="text-[10.5px] font-semibold text-slate-500">{tr.m3MeetTime1}</div>
                    <div className="font-mono-num text-base font-extrabold text-emerald-700">
                      {fmtNum(chaseSol.t1, 2)} s
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-white/90 border border-emerald-200">
                    <div className="text-[10.5px] font-semibold text-slate-500">{tr.m3MeetDist1}</div>
                    <div className="font-mono-num text-base font-extrabold text-sky-700">
                      {fmtNum(chaseSol.s1, 1)} m
                    </div>
                  </div>
                </div>
              )}

              {chaseSol.t2 !== null && chaseSol.s2 !== null && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="p-2 rounded-lg bg-white/90 border border-amber-300">
                    <div className="text-[10.5px] font-semibold text-slate-500">{tr.m3MeetTime2}</div>
                    <div className="font-mono-num text-base font-extrabold text-amber-700">
                      {fmtNum(chaseSol.t2, 2)} s
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-white/90 border border-amber-300">
                    <div className="text-[10.5px] font-semibold text-slate-500">{tr.m3MeetDist2}</div>
                    <div className="font-mono-num text-base font-extrabold text-amber-700">
                      {fmtNum(chaseSol.s2, 1)} m
                    </div>
                  </div>
                </div>
              )}

              {chaseSol.meetingCount === 0 && chaseSol.closestGap !== null && (
                <div className="p-2.5 rounded-lg bg-white/90 border border-rose-200 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">{tr.m3ClosestGap}</span>
                  <span className="font-mono-num text-sm font-extrabold text-rose-600">
                    {fmtNum(chaseSol.closestGap, 2)} m @ {fmtNum(chaseSol.closestTime ?? 0, 2)}s
                  </span>
                </div>
              )}
            </div>

            {/* Live Instantaneous Readout */}
            <div className="p-3.5 rounded-xl bg-sky-50/80 border border-sky-200 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                <span>t = {fmtNum(chaseTime, 2)} s</span>
                <span className="font-mono-num text-slate-950">
                  Δx = {fmtNum(gapNow, 2)} m
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 font-mono-num text-xs">
                <div className="p-2 rounded-lg bg-white border border-rose-200">
                  <div className="text-[11px] font-sans font-extrabold text-red-700">
                    {tr.m3ChaserA}
                  </div>
                  <div className="font-extrabold text-slate-950 mt-0.5">s = {fmtNum(sANow, 1)} m</div>
                  <div className="font-bold text-slate-700">v = {fmtNum(vANow, 1)} m/s</div>
                </div>
                <div className="p-2 rounded-lg bg-white border border-amber-200">
                  <div className="text-[11px] font-sans font-extrabold text-amber-700">
                    {tr.m3TargetB}
                  </div>
                  <div className="font-extrabold text-slate-950 mt-0.5">s = {fmtNum(sBNow, 1)} m</div>
                  <div className="font-bold text-slate-700">v = {fmtNum(vB, 1)} m/s</div>
                </div>
              </div>
            </div>

            {/* Minimum Acceleration Condition */}
            <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-200 space-y-1 mt-auto">
              <div className="text-xs font-extrabold text-amber-950">{tr.m3MinAccTitle}</div>
              <p className="text-xs font-semibold text-amber-900 leading-relaxed">
                {lang === 'bn' ? chaseSol.minAccNoteBn : chaseSol.minAccNoteEn}
              </p>
              <div className="font-mono-num text-[11px] text-slate-600 pt-1">
                D = (u_A − v_B)² + 2·a_A·d₀ = {fmtNum(chaseSol.discriminant, 1)}
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="border-b border-sky-100 pb-3">
              <h2 className="text-[15px] font-extrabold text-slate-950">{tr.m3StoppingCard}</h2>
              <p className="font-mono-num text-xs text-slate-500 mt-0.5">
                s_total = u·t_r + u² / (2a)
              </p>
            </div>

            {/* Safe Stop vs Impact Verdict */}
            <div
              className={`p-3.5 rounded-xl border flex items-center justify-between gap-2 ${
                brakeSol.isSafe
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                  : 'bg-rose-50 border-rose-300 text-rose-950'
              }`}
            >
              <div className="flex items-center gap-2">
                {brakeSol.isSafe ? (
                  <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
                ) : (
                  <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
                )}
                <div>
                  <div className="text-sm font-extrabold">
                    {brakeSol.isSafe ? tr.m3SafeStop : tr.m3ImpactWarn}
                  </div>
                  <div className="text-xs font-semibold opacity-85">
                    {brakeSol.isSafe
                      ? `${tr.m3SafetyMargin}: ${fmtNum(brakeSol.margin, 1)} m`
                      : `${tr.m3ImpactSpeedLabel}: ${fmtNum(brakeSol.impactSpeed, 1)} m/s`}
                  </div>
                </div>
              </div>
            </div>

            {/* Reaction & Braking Distance Cards */}
            <div className="space-y-2.5">
              <div className="p-3 rounded-xl bg-amber-50/80 border border-amber-200">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-amber-950">{tr.m3ReactionZone}</span>
                  <span className="font-mono-num text-sm font-extrabold text-amber-800">
                    {fmtNum(brakeSol.s1, 1)} m
                  </span>
                </div>
                <div className="font-mono-num text-[11.5px] text-amber-900/80 mt-0.5">
                  s₁ = {fmtNum(brakeSol.u, 1)} × {fmtNum(brakeSol.tr, 1)} = {fmtNum(brakeSol.s1, 1)} m
                </div>
              </div>

              <div className="p-3 rounded-xl bg-rose-50/80 border border-rose-200">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-rose-950">{tr.m3BrakingZone}</span>
                  <span className="font-mono-num text-sm font-extrabold text-rose-700">
                    {fmtNum(brakeSol.s2, 1)} m
                  </span>
                </div>
                <div className="font-mono-num text-[11.5px] text-rose-900/80 mt-0.5">
                  s₂ = {fmtNum(brakeSol.u, 1)}² / (2 × {fmtNum(brakeSol.aBrake, 1)}) ={' '}
                  {fmtNum(brakeSol.s2, 1)} m
                </div>
              </div>

              <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 flex items-baseline justify-between">
                <span className="text-xs font-extrabold text-slate-900">
                  s_total = s₁ + s₂ ({fmtNum(brakeSol.tStop, 2)}s)
                </span>
                <span className="font-mono-num text-lg font-extrabold text-slate-950">
                  {fmtNum(brakeSol.sTotal, 1)} m
                </span>
              </div>
            </div>

            {/* Quadratic Proof: 2x Speed => 4x Braking Distance */}
            <div className="p-3.5 rounded-xl bg-slate-900 text-white space-y-2 mt-auto">
              <div className="text-xs font-bold text-emerald-300">{tr.m3QuadProofCard}</div>
              <div className="grid grid-cols-2 gap-2 font-mono-num text-xs">
                <div className="p-2 rounded-lg bg-slate-800 border border-slate-700">
                  <div className="text-slate-400 text-[10.5px]">u = {fmtNum(brakeSol.u, 0)} m/s</div>
                  <div className="text-emerald-300 font-bold text-sm">
                    s₂ = {fmtNum(brakeSol.s2, 1)} m
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-slate-800 border border-rose-500/50">
                  <div className="text-rose-300 text-[10.5px]">
                    2u = {fmtNum(brakeSol.u * 2, 0)} m/s
                  </div>
                  <div className="text-rose-300 font-bold text-sm">
                    4×s₂ = {fmtNum(brakeSol.doubleSpeedS2, 1)} m
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </aside>
    </div>
  );
};
