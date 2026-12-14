/**
 * Canvas renderer for Stack Sort: board, tray, blocks, glow, particles, shake, floating text.
 * It never changes game rules - it only draws the state it is given and animates blocks sliding
 * (each block has a visual "offset" in rows that decays to 0 under gravity).
 */
import { COLS, ROWS, nearMisses, fitsAnywhere, canPlace } from './game.js';
import { getTheme } from './themes.js';

/* Colour-blind friendly palette (Okabe-Ito based). Every colour ALSO has its own shape. */
export const COLORS = [
  { name: 'Sky',    base: '#56B4E9', ink: 'rgba(5,35,60,0.72)',   shape: 'circle' },
  { name: 'Orange', base: '#E69F00', ink: 'rgba(60,30,0,0.72)',   shape: 'square' },
  { name: 'Green',  base: '#009E73', ink: 'rgba(255,255,255,0.92)', shape: 'triangle' },
  { name: 'Pink',   base: '#CC79A7', ink: 'rgba(60,5,40,0.7)',    shape: 'diamond' },
  { name: 'Yellow', base: '#F0E442', ink: 'rgba(60,50,0,0.72)',   shape: 'star' },
  { name: 'Red',    base: '#D55E00', ink: 'rgba(255,255,255,0.92)', shape: 'cross' },
];

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => Math.max(0, Math.min(255, Math.round(amt >= 0 ? v + (255 - v) * amt : v * (1 + amt))));
  return 'rgb(' + f(n >> 16) + ',' + f((n >> 8) & 255) + ',' + f(n & 255) + ')';
}
for (const c of COLORS) { c.light = shade(c.base, 0.35); c.dark = shade(c.base, -0.3); }

const FONT = '"Segoe UI", system-ui, -apple-system, Roboto, sans-serif';
const G = 130;           // fall gravity, rows / s^2
const FLASH_TIME = 0.28; // seconds

function symbol(ctx, shape, cx, cy, r) {
  ctx.beginPath();
  switch (shape) {
    case 'circle': ctx.arc(cx, cy, r, 0, 7); break;
    case 'square': ctx.rect(cx - r * 0.85, cy - r * 0.85, r * 1.7, r * 1.7); break;
    case 'triangle': ctx.moveTo(cx, cy - r * 1.05); ctx.lineTo(cx + r * 1.05, cy + r * 0.8); ctx.lineTo(cx - r * 1.05, cy + r * 0.8); ctx.closePath(); break;
    case 'diamond': ctx.moveTo(cx, cy - r * 1.15); ctx.lineTo(cx + r * 0.9, cy); ctx.lineTo(cx, cy + r * 1.15); ctx.lineTo(cx - r * 0.9, cy); ctx.closePath(); break;
    case 'star':
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.48 : r * 1.12;
        ctx[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
      }
      ctx.closePath(); break;
    case 'cross': {
      const t = r * 0.36;
      ctx.moveTo(cx - t, cy - r); ctx.lineTo(cx + t, cy - r); ctx.lineTo(cx + t, cy - t); ctx.lineTo(cx + r, cy - t);
      ctx.lineTo(cx + r, cy + t); ctx.lineTo(cx + t, cy + t); ctx.lineTo(cx + t, cy + r); ctx.lineTo(cx - t, cy + r);
      ctx.lineTo(cx - t, cy + t); ctx.lineTo(cx - r, cy + t); ctx.lineTo(cx - r, cy - t); ctx.lineTo(cx - t, cy - t); ctx.closePath(); break;
    }
  }
  ctx.fill();
}

export function drawBlock(ctx, x, y, s, ci, { alpha = 1, scale = 1, sx = 1, sy = 1, shadow = false } = {}) {
  const col = COLORS[ci];
  if (!col) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x + s / 2, y + s);
  ctx.scale(scale * sx, scale * sy);
  ctx.translate(-s / 2, -s);
  const pad = s * 0.05, w = s - pad * 2, rad = s * 0.2;
  if (shadow) { ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = s * 0.35; ctx.shadowOffsetY = s * 0.12; }
  const g = ctx.createLinearGradient(0, pad, 0, s - pad);
  g.addColorStop(0, col.light); g.addColorStop(0.45, col.base); g.addColorStop(1, col.dark);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.roundRect(pad, pad, w, w, rad); ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = Math.max(1, s * 0.04); ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  ctx.beginPath(); ctx.roundRect(pad + s * 0.06, pad + s * 0.05, w - s * 0.12, w * 0.3, rad * 0.7); ctx.fill();
  ctx.fillStyle = col.ink;
  symbol(ctx, col.shape, s / 2, s / 2 + s * 0.02, s * 0.2);
  ctx.restore();
}

const ease = (p) => 1 - Math.pow(1 - Math.min(1, Math.max(0, p)), 3);

export class Renderer {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.state = null;
    this.vis = [];
    this.particles = [];
    this.floaters = [];
    this.flash = new Map();
    this.shakeAmt = 0;
    this.t = 0;
    this.fast = false;
    this.selected = 0;
    this.drag = null;       // { idx, x, y }
    this.hoverCol = -1;
    this.trayIn = [1, 1, 1];
    this.invalid = { col: -1, t: -9 };
    this.trayShake = { idx: -1, t: -9 };
    this.L = null;
    this.settleWaiters = [];
    this.setTheme('dubai');
    this.last = 0;
    this.raf = 0;
    this.active = false;
  }

  /* ----- setup ----- */
  setTheme(id) {
    this.theme = getTheme(id);
    this.bg = null;
    if (this.L) this.buildBg();
  }

  setState(state) {
    this.state = state;
    this.vis = state.cols.map((col) => col.map(() => ({ off: 0, vel: 0, sq: 0 })));
    this.flash.clear();
    this.drag = null;
    this.trayIn = [1, 1, 1];
  }

  resize() {
    const r = this.cv.getBoundingClientRect();
    const w = r.width, h = r.height;
    if (!w || !h) return false;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.cv.width = Math.round(w * dpr);
    this.cv.height = Math.round(h * dpr);
    this.dpr = dpr;
    const pad = 8;
    const cs = Math.floor(Math.min((w - pad * 2) / COLS, (h - pad * 2 - 10) / (ROWS + 2.7)));
    const total = cs * ROWS + 10 + cs * 2.7;
    const extra = Math.max(0, h - pad * 2 - total);
    const by = pad + extra * 0.25;
    const bh = cs * ROWS, bw = cs * COLS;
    const trayTop = by + bh + 10 + extra * 0.1;
    this.L = { w, h, cs, bx: (w - bw) / 2, by, bw, bh, trayTop, trayH: h - pad - trayTop, slotW: bw / 3, dpr };
    this.buildBg();
    return true;
  }

  buildBg() {
    const { w, h, dpr } = this.L;
    const off = document.createElement('canvas');
    off.width = Math.round(w * dpr); off.height = Math.round(h * dpr);
    const c = off.getContext('2d');
    c.scale(dpr, dpr);
    this.theme.drawStatic(c, w, h);
    this.bg = off;
  }

  start() {
    if (this.active) return;
    this.active = true;
    this.last = performance.now();
    const loop = (now) => {
      if (!this.active) return;
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.update(dt);
      this.draw();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }
  stop() { this.active = false; cancelAnimationFrame(this.raf); }

  /* ----- coordinates ----- */
  cellX(c) { return this.L.bx + c * this.L.cs; }
  cellY(r) { return this.L.by + this.L.bh - (r + 1) * this.L.cs; }
  toLocal(e) {
    const r = this.cv.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  colAt(x, y) {
    const { bx, bw, cs, trayTop } = this.L;
    if (x < bx - 4 || x > bx + bw + 4 || y > trayTop - 2) return -1;
    return Math.max(0, Math.min(COLS - 1, Math.floor((x - bx) / cs)));
  }
  slotAt(x, y) {
    const { bx, bw, slotW, trayTop, trayH } = this.L;
    if (y < trayTop - 4 || y > trayTop + trayH + 4 || x < bx || x > bx + bw) return -1;
    return Math.min(2, Math.floor((x - bx) / slotW));
  }
  slotCenter(i) {
    const { bx, slotW, trayTop, trayH } = this.L;
    return { x: bx + slotW * (i + 0.5), y: trayTop + trayH * 0.55 };
  }
  /** Canvas-space centre of a cell (for effects). */
  cellCenter(c, r) { return { x: this.cellX(c) + this.L.cs / 2, y: this.cellY(r) + this.L.cs / 2 }; }

  /* ----- animation hooks (called by the controller) ----- */
  dropBlocks(c, startRow, count) {
    const arr = this.vis[c];
    while (arr.length > startRow) arr.pop();
    for (let k = 0; k < count; k++) arr.push({ off: ROWS + 1 - startRow, vel: 2, sq: 0 });
    if (this.fast) this.snap();
  }
  applyFalls(falls) {
    for (const { c, map } of falls) {
      const old = this.vis[c];
      const nv = [];
      for (const { from, to } of map) {
        const b = old[from] || { off: 0, vel: 0, sq: 0 };
        b.off += from - to;
        b.vel = 0;
        nv[to] = b;
      }
      this.vis[c] = nv;
    }
    this.flash.clear();
    if (this.fast) this.snap();
  }
  removeTop(c, n) { this.vis[c].length = Math.max(0, this.vis[c].length - n); }
  snap() { for (const col of this.vis) for (const b of col) { b.off = 0; b.vel = 0; } }
  flashCells(cells) { for (const { c, r } of cells) this.flash.set(c + ',' + r, this.t); }
  burst(cells, count = 9) {
    for (const { c, r, color } of cells) {
      const p = this.cellCenter(c, r);
      for (let i = 0; i < count && this.particles.length < 450; i++) {
        const a = Math.random() * Math.PI * 2, sp = 90 + Math.random() * 260;
        const life = 0.5 + Math.random() * 0.5;
        this.particles.push({
          x: p.x, y: p.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120,
          life, max: life, size: 3 + Math.random() * 5,
          color: Math.random() < 0.25 ? '#ffffff' : COLORS[color].base, rot: Math.random() * 6, spin: (Math.random() - 0.5) * 12,
        });
      }
    }
  }
  floatText(text, x, y, color = '#fff', size = 22) { this.floaters.push({ text, x, y, color, size, t: 0, life: 1 }); }
  shake(a) { this.shakeAmt = Math.max(this.shakeAmt, a); }
  invalidDrop(c) { this.invalid = { col: c, t: this.t }; }
  shakeTray(idx) { this.trayShake = { idx, t: this.t }; }
  trayDealt() { this.trayIn = this.fast ? [1, 1, 1] : [0, -0.15, -0.3]; }

  /** Resolves when every block has landed. */
  settle() {
    return new Promise((resolve) => {
      if (this.isSettled()) return resolve();
      this.settleWaiters.push(resolve);
      setTimeout(() => { this.snap(); this.flushSettle(); }, 1500); // safety net (e.g. hidden tab: no rAF)
    });
  }
  isSettled() { return this.vis.every((col) => col.every((b) => b.off <= 0)); }
  flushSettle() { const w = this.settleWaiters; this.settleWaiters = []; w.forEach((f) => f()); }

  /* ----- update ----- */
  update(dt) {
    this.t += dt;
    for (const col of this.vis) {
      for (const b of col) {
        if (b.off > 0) {
          b.vel += G * dt;
          b.off -= b.vel * dt;
          if (b.off <= 0) { b.off = 0; if (b.vel > 8) b.sq = 0.16; b.vel = 0; }
        }
        if (b.sq > 0) b.sq = Math.max(0, b.sq - dt);
      }
    }
    for (const p of this.particles) {
      p.life -= dt; p.vy += 620 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.spin * dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const f of this.floaters) { f.t += dt; f.y -= 38 * dt; }
    this.floaters = this.floaters.filter((f) => f.t < f.life);
    this.shakeAmt *= Math.pow(0.0025, dt);
    if (this.shakeAmt < 0.2) this.shakeAmt = 0;
    for (let i = 0; i < 3; i++) if (this.trayIn[i] < 1) this.trayIn[i] = Math.min(1, this.trayIn[i] + dt * 3.2);
    if (this.settleWaiters.length && this.isSettled()) this.flushSettle();
  }

  /* ----- draw ----- */
  draw() {
    const { ctx, L, state } = this;
    if (!L || !state) return;
    ctx.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
    ctx.clearRect(0, 0, L.w, L.h);
    ctx.save();
    if (this.shakeAmt > 0) ctx.translate((Math.random() - 0.5) * this.shakeAmt * 2, (Math.random() - 0.5) * this.shakeAmt * 2);
    // background
    if (this.bg) ctx.drawImage(this.bg, 0, 0, L.w, L.h);
    if (this.theme.drawDynamic) this.theme.drawDynamic(ctx, L.w, L.h, this.t);
    this.drawBoard();
    this.drawTray();
    this.drawEffects();
    ctx.restore();
  }

  drawBoard() {
    const { ctx, L, state } = this;
    const { cs, bx, by, bw, bh } = L;
    // panel
    ctx.fillStyle = 'rgba(5,9,22,0.52)';
    ctx.beginPath(); ctx.roundRect(bx - 7, by - 7, bw + 14, bh + 14, 16); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 1.5; ctx.stroke();

    const nm = nearMisses(state);
    const pulse = 0.5 + 0.5 * Math.sin(this.t * 4);
    for (let c = 0; c < COLS; c++) {
      const x = this.cellX(c);
      ctx.fillStyle = c % 2 ? 'rgba(255,255,255,0.045)' : 'rgba(255,255,255,0.08)';
      ctx.beginPath(); ctx.roundRect(x + 2, by + 1, cs - 4, bh - 2, 10); ctx.fill();
      // slot dots so players can see the 8-cell height
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      for (let r = 0; r < ROWS; r++) { ctx.beginPath(); ctx.arc(x + cs / 2, this.cellY(r) + cs / 2, 2, 0, 7); ctx.fill(); }
      const h = state.cols[c].length;
      // danger: one slot left
      if (h >= ROWS - 1) {
        ctx.fillStyle = 'rgba(255,60,60,' + (0.06 + 0.1 * pulse * (h >= ROWS ? 1.2 : 1)) + ')';
        ctx.beginPath(); ctx.roundRect(x + 2, by + 1, cs - 4, bh - 2, 10); ctx.fill();
      }
      // near-miss glow: this column is one block away from a clear
      if (nm[c] >= 0 && h < ROWS) {
        const col = COLORS[nm[c]];
        const gy = this.cellY(h);
        const grad = ctx.createLinearGradient(0, gy + cs, 0, by);
        grad.addColorStop(0, col.base); grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.save();
        ctx.globalAlpha = 0.16 + 0.12 * pulse;
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.roundRect(x + 2, by + 1, cs - 4, bh - 2, 10); ctx.fill();
        ctx.globalAlpha = 0.45 + 0.4 * pulse;
        ctx.strokeStyle = col.base; ctx.lineWidth = 2; ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.roundRect(x + 5, gy + 4, cs - 10, cs - 8, 9); ctx.stroke();
        ctx.restore();
      }
      // invalid-drop flash
      if (this.invalid.col === c && this.t - this.invalid.t < 0.35) {
        ctx.fillStyle = 'rgba(255,70,70,' + 0.35 * (1 - (this.t - this.invalid.t) / 0.35) + ')';
        ctx.beginPath(); ctx.roundRect(x + 2, by + 1, cs - 4, bh - 2, 10); ctx.fill();
      }
    }

    // ghost / hover preview of the selected or dragged piece
    const idx = this.drag ? this.drag.idx : this.selected;
    const piece = state.tray[idx];
    const hc = this.hoverCol;
    if (piece && hc >= 0 && canPlace(state, piece, hc)) {
      const x = this.cellX(hc);
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.beginPath(); ctx.roundRect(x + 2, by + 1, cs - 4, bh - 2, 10); ctx.fill();
      piece.forEach((ci, k) => drawBlock(ctx, x, this.cellY(state.cols[hc].length + k), cs, ci, { alpha: 0.35 }));
    }

    // blocks (clipped so falling blocks slide in from the top edge of the board)
    ctx.save();
    ctx.beginPath(); ctx.roundRect(bx - 4, by - 4, bw + 8, bh + 8, 14); ctx.clip();
    for (let c = 0; c < COLS; c++) {
      const col = state.cols[c];
      for (let r = 0; r < col.length; r++) {
        const b = (this.vis[c] && this.vis[c][r]) || { off: 0, sq: 0 };
        const x = this.cellX(c), y = this.cellY(r + b.off);
        const fl = this.flash.get(c + ',' + r);
        let opts = { sx: 1 + b.sq * 0.9, sy: 1 - b.sq * 1.1 };
        if (fl !== undefined) {
          const p = Math.min(1, (this.t - fl) / FLASH_TIME);
          opts = { scale: 1 + 0.18 * Math.sin(p * Math.PI) };
          drawBlock(ctx, x, y, cs, col[r], opts);
          ctx.save();
          ctx.globalAlpha = 0.35 + 0.55 * Math.abs(Math.sin(p * Math.PI * 3));
          ctx.fillStyle = '#fff';
          ctx.beginPath(); ctx.roundRect(x + cs * 0.05, y + cs * 0.05, cs * 0.9, cs * 0.9, cs * 0.2); ctx.fill();
          ctx.restore();
        } else drawBlock(ctx, x, y, cs, col[r], opts);
      }
    }
    ctx.restore();
  }

  drawTray() {
    const { ctx, L, state } = this;
    const { cs, bx, bw, trayTop, trayH, slotW } = L;
    ctx.fillStyle = 'rgba(5,9,22,0.6)';
    ctx.beginPath(); ctx.roundRect(bx - 7, trayTop, bw + 14, trayH, 16); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1.5; ctx.stroke();
    const bs = cs * 0.86;
    for (let i = 0; i < 3; i++) {
      const piece = state.tray[i];
      const sc = this.slotCenter(i);
      // slot plate
      const sel = i === this.selected && piece && !state.over;
      ctx.fillStyle = sel ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.05)';
      ctx.beginPath(); ctx.roundRect(bx + slotW * i + 5, trayTop + 8, slotW - 10, trayH - 16, 14); ctx.fill();
      if (sel) { ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 2; ctx.stroke(); }
      if (!piece) continue;
      if (this.drag && this.drag.idx === i) continue; // drawn in effects layer
      const inP = ease(this.trayIn[i]);
      if (this.trayIn[i] <= 0) continue;
      const fits = fitsAnywhere(state, piece);
      let ox = 0;
      if (this.trayShake.idx === i && this.t - this.trayShake.t < 0.3) ox = Math.sin((this.t - this.trayShake.t) * 60) * 6;
      const top = sc.y + (piece.length * bs) / 2;
      piece.forEach((ci, k) => {
        drawBlock(ctx, sc.x - bs / 2 + ox, top - (k + 1) * bs + (1 - inP) * cs * 2.5, bs, ci, { alpha: (fits ? 1 : 0.35) * inP, scale: sel ? 1.06 : 1 });
      });
    }
  }

  drawEffects() {
    const { ctx, L, state } = this;
    // dragged piece follows the pointer, lifted above the finger
    if (this.drag) {
      const piece = state.tray[this.drag.idx];
      if (piece) {
        const x = this.drag.x - L.cs / 2, base = this.drag.y - L.cs * 1.25;
        piece.forEach((ci, k) => drawBlock(ctx, x, base - k * L.cs, L.cs, ci, { shadow: true, scale: 1.04 }));
      }
    }
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life / (p.max * 0.7)));
      ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
      ctx.restore();
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const f of this.floaters) {
      const p = f.t / f.life;
      ctx.save();
      ctx.globalAlpha = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;
      const s = f.size * (1 + 0.35 * Math.max(0, 1 - p * 5));
      ctx.font = '800 ' + s + 'px ' + FONT;
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }
  }
}
