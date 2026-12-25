import { cornerDrop, snowCell, snowHeight } from './snowGeometry.ts';

// The lumps a wiped stretch of snow breaks into (SnowPile.tsx; 25 December, on request, measured on a recording): they jump, follow the
// pointer a little, fall behind the card and show again under it, where they fade. Lengths in px, y = 0 on the card's top edge.
export type Lump = { x: number; y: number; vx: number; vy: number; r: number; flat: number; turn: number };
const gravity = 300, drag = 2; // px/s², 1/s
const perCell = 0.4; // lumps for each stretch of full snow
const leastGrowth = 0.06; // thinner snow goes without lumps: a pointer held still would keep throwing them
const mostLumps = 160;
const room = { side: 24, top: 64, fade: 14, tall: 40 } as const;
const tallCard = 120; // from here a lump would be gone too long behind the card: it does not come out under it

// `growth` 0…1 of the snow on cells `first`…`last` before the wipe, `sweep` the pointer's speed along the edge in px/s.
export function breakSnow(growth: readonly number[], first: number, width: number, radius: number, sweep: number, random = Math.random): Lump[] {
  const push = Math.max(-90, Math.min(90, sweep * 0.15));
  const lumps: Lump[] = [];
  growth.forEach((level, index) => {
    if (level < leastGrowth || random() >= perCell * level) return;
    const x = Math.min(width, (first + index) * snowCell);
    lumps.push({
      x, y: cornerDrop(x, width, radius) - random() * snowHeight * level,
      vx: push * (0.5 + 0.7 * random()) + (random() - 0.5) * 70, vy: -40 - 110 * random(),
      r: 1.3 + 1.5 * random(), flat: 0.8 + 0.2 * random(), turn: random() * Math.PI,
    });
  });
  return lumps;
}

export function moveLump(lump: Lump, seconds: number): void {
  const slow = Math.exp(-drag * seconds);
  lump.vx *= slow;
  lump.vy = lump.vy * slow + gravity * seconds;
  lump.x += lump.vx * seconds;
  lump.y += lump.vy * seconds;
}

// The canvas is there only while something is falling: nothing is left running, or in memory, at rest.
export function createSnowBurst(host: HTMLElement, radius: number, ink: { fill: string; outline: string | null }) {
  let lumps: Lump[] = [], canvas: HTMLCanvasElement | null = null, frame = 0, last = 0, width = 0, card = 0;
  const below = () => card > tallCard ? room.tall : card + room.fade;
  const stop = () => {
    cancelAnimationFrame(frame);
    canvas?.remove();
    canvas = null;
    lumps = [];
  };
  const open = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2), wide = width + room.side * 2, high = room.top + below();
    canvas = document.createElement('canvas');
    canvas.width = Math.round(wide * dpr);
    canvas.height = Math.round(high * dpr);
    canvas.style.cssText = `position:absolute;left:${-room.side}px;top:${-room.top}px;width:${wide}px;height:${high}px;pointer-events:none`;
    const ctx = canvas.getContext('2d');
    if (!ctx) { canvas = null; return; }
    ctx.setTransform(dpr, 0, 0, dpr, room.side * dpr, room.top * dpr);
    // Everything but the card: the lumps go behind it.
    const outside = new Path2D();
    outside.rect(-room.side, -room.top, wide, high);
    if (outside.roundRect) outside.roundRect(0, 0, width, card, Math.min(radius, card / 2));
    else outside.rect(0, 0, width, card);
    ctx.clip(outside, 'evenodd');
    ctx.fillStyle = ink.fill;
    ctx.lineWidth = 0.75;
    if (ink.outline) ctx.strokeStyle = ink.outline;
    host.appendChild(canvas);
    last = performance.now();
    const tick = (now: number) => {
      const seconds = Math.min(0.05, Math.max(0, now - last) / 1000), end = below();
      last = now;
      ctx.clearRect(-room.side, -room.top, wide, high);
      for (const lump of lumps) {
        moveLump(lump, seconds);
        ctx.globalAlpha = Math.min(1, Math.max(0, (end - lump.y) / room.fade));
        ctx.beginPath();
        ctx.ellipse(lump.x, lump.y, lump.r, lump.r * lump.flat, lump.turn, 0, Math.PI * 2);
        ctx.fill();
        if (ink.outline) ctx.stroke();
      }
      lumps = lumps.filter((lump) => lump.y < end && lump.x > -room.side && lump.x < width + room.side);
      if (lumps.length === 0) stop();
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  };
  return {
    // `size`: the card's own, read again for each burst from rest.
    add(more: Lump[], size: () => { width: number; height: number }) {
      if (more.length === 0) return;
      lumps.push(...more.slice(0, Math.max(0, mostLumps - lumps.length)));
      if (canvas) return;
      ({ width, height: card } = size());
      open();
      if (!canvas) lumps = [];
    },
    stop,
  };
}
