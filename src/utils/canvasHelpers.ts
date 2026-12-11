/**
 * High-DPI HTML5 Canvas scientific rendering primitives
 */

export function prepareHiDPICanvas(
  canvas: HTMLCanvasElement,
  width: number,
  height: number
): CanvasRenderingContext2D | null {
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const targetW = Math.max(1, Math.floor(width * dpr));
  const targetH = Math.max(1, Math.floor(height * dpr));

  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

export function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export function drawVectorArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  label?: string,
  lineWidth = 3
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 3) return;

  const angle = Math.atan2(dy, dx);
  const headLen = Math.min(11, Math.max(7, len * 0.28));

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Shaft
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2 - Math.cos(angle) * (headLen * 0.72), y2 - Math.sin(angle) * (headLen * 0.72));
  ctx.stroke();

  // Arrowhead
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(
    x2 - headLen * Math.cos(angle - Math.PI / 6),
    y2 - headLen * Math.sin(angle - Math.PI / 6)
  );
  ctx.lineTo(
    x2 - headLen * Math.cos(angle + Math.PI / 6),
    y2 - headLen * Math.sin(angle + Math.PI / 6)
  );
  ctx.closePath();
  ctx.fill();

  if (label) {
    ctx.font = '800 12.5px "IBM Plex Mono", "Plus Jakarta Sans", "Hind Siliguri", monospace';
    const textW = ctx.measureText(label).width;
    const midX = (x1 + x2) / 2;
    const midY = y1 - 13;
    drawRoundedRect(ctx, midX - textW / 2 - 7, midY - 11, textW + 14, 20, 5);
    ctx.fillStyle = 'rgba(255,255,255,0.97)';
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, midX, midY - 1);
  }

  ctx.restore();
}

export interface VehicleDrawOptions {
  x: number; // center x
  y: number; // road surface y (wheels touch y)
  scale?: number;
  bodyColor: string;
  accentColor: string;
  darkColor?: string;
  wheelAngle: number;
  braking?: boolean;
  label?: string;
  facingLeft?: boolean;
}

export function drawScientificVehicle(
  ctx: CanvasRenderingContext2D,
  opts: VehicleDrawOptions
) {
  const {
    x,
    y,
    scale = 1,
    bodyColor,
    accentColor,
    darkColor,
    wheelAngle,
    braking = false,
    label,
    facingLeft = false,
  } = opts;

  ctx.save();
  ctx.translate(x, y);
  if (facingLeft) ctx.scale(-1, 1);
  ctx.scale(scale, scale);

  // Ground contact shadow
  ctx.fillStyle = 'rgba(2, 6, 23, 0.22)';
  ctx.beginPath();
  ctx.ellipse(0, -1, 36, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Sleek metallic sports-sedan chassis
  ctx.beginPath();
  ctx.moveTo(-36, -10);
  ctx.lineTo(-34, -20);
  ctx.quadraticCurveTo(-29, -23, -18, -23);
  ctx.lineTo(-9, -34);
  ctx.quadraticCurveTo(-3, -37, 10, -36);
  ctx.quadraticCurveTo(19, -35, 25, -24);
  ctx.quadraticCurveTo(36, -21, 38, -14);
  ctx.lineTo(38, -10);
  ctx.closePath();

  const grad = ctx.createLinearGradient(0, -37, 0, -9);
  grad.addColorStop(0, accentColor);
  grad.addColorStop(0.55, bodyColor);
  grad.addColorStop(1, darkColor ?? bodyColor);
  ctx.fillStyle = grad;
  ctx.fill();

  // Crisp glossy roof highlight
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-16, -23);
  ctx.lineTo(23, -23);
  ctx.stroke();

  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Cabin glass canopy
  ctx.beginPath();
  ctx.moveTo(-14, -23);
  ctx.lineTo(-7, -33);
  ctx.lineTo(9, -33);
  ctx.lineTo(19, -23);
  ctx.closePath();
  const glassGrad = ctx.createLinearGradient(0, -33, 0, -23);
  glassGrad.addColorStop(0, '#f0f9ff');
  glassGrad.addColorStop(1, '#bae6fd');
  ctx.fillStyle = glassGrad;
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Center pillar
  ctx.beginPath();
  ctx.moveTo(1, -33);
  ctx.lineTo(2, -23);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Headlight glow
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.roundRect(33, -19, 5, 4.5, 2);
  ctx.fill();

  // Tail / Brake light
  ctx.fillStyle = braking ? '#ff2a55' : '#881337';
  ctx.beginPath();
  ctx.roundRect(-35.5, -19.5, 4.5, 5, 1.5);
  ctx.fill();
  if (braking) {
    ctx.save();
    ctx.fillStyle = 'rgba(244, 63, 94, 0.42)';
    ctx.beginPath();
    ctx.arc(-36, -17, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Wheels with rotating alloy spokes
  const wheelPositions = [-20, 20];
  for (const wx of wheelPositions) {
    ctx.save();
    ctx.translate(wx, -9);
    // Tire
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fillStyle = '#020617';
    ctx.fill();
    // Rim
    ctx.beginPath();
    ctx.arc(0, 0, 5.6, 0, Math.PI * 2);
    ctx.fillStyle = '#f1f5f9';
    ctx.fill();
    // Spokes
    ctx.rotate(wheelAngle);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    for (let k = 0; k < 3; k++) {
      const a = (k * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * -5, Math.sin(a) * -5);
      ctx.lineTo(Math.cos(a) * 5, Math.sin(a) * 5);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 2, 0, Math.PI * 2);
    ctx.fillStyle = '#020617';
    ctx.fill();
    ctx.restore();
  }

  // Bold Vehicle Label badge
  if (label) {
    ctx.save();
    if (facingLeft) ctx.scale(-1, 1);
    ctx.font = '800 11px "Plus Jakarta Sans", "Hind Siliguri", sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, -15);
    ctx.restore();
  }

  ctx.restore();
}

export function drawCalibratedRoad(
  ctx: CanvasRenderingContext2D,
  xLeft: number,
  xRight: number,
  roadY: number,
  roadHeight: number,
  minM: number,
  maxM: number,
  tickStep: number
) {
  const width = xRight - xLeft;
  const mapX = (m: number) => xLeft + ((m - minM) / (maxM - minM)) * width;

  // Road deck
  drawRoundedRect(ctx, xLeft, roadY, width, roadHeight, 8);
  const roadGrad = ctx.createLinearGradient(0, roadY, 0, roadY + roadHeight);
  roadGrad.addColorStop(0, '#334155');
  roadGrad.addColorStop(1, '#1e293b');
  ctx.fillStyle = roadGrad;
  ctx.fill();

  // Crisp top shoulder line
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(xLeft + 6, roadY + 2.5);
  ctx.lineTo(xRight - 6, roadY + 2.5);
  ctx.stroke();

  // Dashed lane divider
  ctx.save();
  ctx.setLineDash([12, 10]);
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.52)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(xLeft + 10, roadY + roadHeight / 2);
  ctx.lineTo(xRight - 10, roadY + roadHeight / 2);
  ctx.stroke();
  ctx.restore();

  // Bold meter tick ruler underneath road
  const firstTick = Math.ceil(minM / tickStep) * tickStep;
  ctx.font = '700 11.5px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  for (let m = firstTick; m <= maxM + 1e-6; m += tickStep) {
    const px = mapX(m);
    ctx.strokeStyle = m === 0 ? '#059669' : '#475569';
    ctx.lineWidth = m === 0 ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(px, roadY + roadHeight);
    ctx.lineTo(px, roadY + roadHeight + 6);
    ctx.stroke();

    ctx.fillStyle = m === 0 ? '#047857' : '#0f172a';
    ctx.fillText(`${Math.round(m)}m`, px, roadY + roadHeight + 8);
  }
}

export function niceStep(range: number, targetTicks = 5): number {
  if (range <= 0) return 1;
  const rough = range / targetTicks;
  const pow10 = Math.pow(10, Math.floor(Math.log10(rough)));
  const norm = rough / pow10;
  if (norm <= 1.2) return 1 * pow10;
  if (norm <= 2.5) return 2 * pow10;
  if (norm <= 5.5) return 5 * pow10;
  return 10 * pow10;
}
