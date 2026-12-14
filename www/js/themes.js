/**
 * Board themes, drawn entirely in code (no image files).
 * Each theme has a cached static layer (drawStatic) and an optional light animated layer (drawDynamic).
 */
import { mulberry32 } from './game.js';

function rnd(seed) { return mulberry32(seed); }

function sky(ctx, w, h, stops) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  stops.forEach(([p, c]) => g.addColorStop(p, c));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function stars(ctx, w, h, n, seed, maxY = 0.6) {
  const r = rnd(seed);
  for (let i = 0; i < n; i++) {
    ctx.globalAlpha = 0.3 + r() * 0.7;
    ctx.fillStyle = '#fff';
    const s = r() < 0.12 ? 2 : 1;
    ctx.fillRect(r() * w, r() * h * maxY, s, s);
  }
  ctx.globalAlpha = 1;
}

/* ---------------- Dubai skyline ---------------- */
function drawDubai(ctx, w, h) {
  sky(ctx, w, h, [[0, '#071433'], [0.45, '#1b3a6b'], [0.72, '#e4805a'], [0.78, '#f2b36b'], [0.78, '#0c2a4a'], [1, '#06182c']]);
  stars(ctx, w, h, 90, 11, 0.5);
  // moon
  ctx.fillStyle = '#fdf3d0';
  ctx.beginPath(); ctx.arc(w * 0.18, h * 0.12, w * 0.04, 0, 7); ctx.fill();
  const horizon = h * 0.78;
  const r = rnd(5);
  // far buildings
  ctx.fillStyle = '#16264a';
  for (let x = 0; x < w; ) {
    const bw = 14 + r() * 26, bh = 30 + r() * h * 0.12;
    ctx.fillRect(x, horizon - bh, bw, bh); x += bw + 2;
  }
  // near buildings
  ctx.fillStyle = '#0a1330';
  for (let x = -5; x < w; ) {
    const bw = 18 + r() * 30, bh = 40 + r() * h * 0.17;
    ctx.fillRect(x, horizon - bh, bw, bh); x += bw + 3 + r() * 6;
  }
  // Burj Khalifa
  const bx = w * 0.74, by = horizon;
  ctx.fillStyle = '#0a1330';
  const tiers = [[26, 0.16], [20, 0.30], [15, 0.45], [11, 0.58], [7, 0.69], [4, 0.78]];
  let prevTop = by;
  tiers.forEach(([tw, p], i) => {
    const top = by - h * 0.46 * p;
    ctx.beginPath();
    ctx.moveTo(bx - tw, prevTop); ctx.lineTo(bx - tw * 0.8, top); ctx.lineTo(bx + tw * 0.8, top); ctx.lineTo(bx + tw, prevTop); ctx.closePath(); ctx.fill();
    prevTop = top; if (i === tiers.length - 1) { ctx.fillRect(bx - 1.2, top - h * 0.1, 2.4, h * 0.1); }
  });
  ctx.fillStyle = '#ffd76a';
  for (let i = 0; i < 24; i++) ctx.fillRect(bx - 2 + (r() - 0.5) * 8, by - r() * h * 0.4, 1.2, 1.5);
  // Burj Al Arab sail
  const sx = w * 0.12;
  ctx.fillStyle = '#0a1330';
  ctx.beginPath(); ctx.moveTo(sx, horizon); ctx.quadraticCurveTo(sx + 26, horizon - h * 0.12, sx + 6, horizon - h * 0.2);
  ctx.lineTo(sx - 4, horizon - h * 0.2); ctx.quadraticCurveTo(sx - 8, horizon - h * 0.1, sx - 2, horizon); ctx.fill();
  // windows glow
  for (let i = 0; i < 160; i++) {
    ctx.fillStyle = r() < 0.5 ? '#ffd76a' : '#9fd3ff';
    ctx.globalAlpha = 0.5;
    ctx.fillRect(r() * w, horizon - r() * h * 0.2, 1.5, 1.5);
  }
  ctx.globalAlpha = 1;
  // water + reflections
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(244,168,107,0.25)' : 'rgba(255,255,255,0.12)';
    ctx.fillRect(r() * w, horizon + 6 + r() * (h - horizon - 8), 10 + r() * 40, 1.5);
  }
}
function dynDubai(ctx, w, h, t) {
  const r = rnd(77);
  for (let i = 0; i < 18; i++) {
    const x = r() * w, y = r() * h * 0.4;
    ctx.globalAlpha = 0.25 + 0.55 * Math.abs(Math.sin(t * 1.3 + i * 1.7));
    ctx.fillStyle = '#fff';
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.globalAlpha = 1;
}

/* ---------------- Metro ---------------- */
function drawMetro(ctx, w, h) {
  ctx.fillStyle = '#10141b'; ctx.fillRect(0, 0, w, h);
  const vx = w * 0.5, vy = h * 0.42;
  // tunnel walls / ceiling / floor shading
  const g = ctx.createRadialGradient(vx, vy, 10, vx, vy, h * 0.8);
  g.addColorStop(0, '#2a3342'); g.addColorStop(1, '#0b0e13');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(140,160,190,0.18)'; ctx.lineWidth = 1;
  for (let i = -8; i <= 8; i++) { // radial lines
    ctx.beginPath(); ctx.moveTo(vx, vy); ctx.lineTo(vx + i * w * 0.18, i % 2 ? h : 0); ctx.stroke();
  }
  // ceiling light strips receding
  for (let k = 1; k < 9; k++) {
    const s = Math.pow(0.72, k);
    const y = vy - (vy - 0) * (1 - s) * 0.95 - 4;
    const lw = w * 0.5 * (1 - s) + 8;
    ctx.fillStyle = 'rgba(255,255,230,' + (0.9 - k * 0.07) + ')';
    ctx.shadowColor = '#fff7c4'; ctx.shadowBlur = 12;
    ctx.fillRect(vx - lw / 2, y, lw, 4 + (1 - s) * 5);
  }
  ctx.shadowBlur = 0;
  // platform edge (tactile strip) and floor
  const fy = h * 0.86;
  ctx.fillStyle = '#1a1f29'; ctx.fillRect(0, fy, w, h - fy);
  ctx.fillStyle = '#f5c518'; ctx.fillRect(0, fy, w, 5);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  for (let x = 0; x < w; x += 9) ctx.fillRect(x, fy + 1, 4, 3);
  // line sign with M
  const sx = w * 0.5 - 30, sy = 14;
  ctx.fillStyle = '#e1251b'; ctx.beginPath(); ctx.roundRect(sx, sy, 60, 26, 6); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 18px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('M  RED', sx + 30, sy + 14);
  // wall tiles
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  for (let y = 0; y < h; y += 36) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w * 0.12, y); ctx.moveTo(w * 0.88, y); ctx.lineTo(w, y); ctx.stroke(); }
}
function dynMetro(ctx, w, h, t) {
  // soft light sweep as if a train passes in the distance
  const x = ((t * 40) % (w + 200)) - 100;
  const g = ctx.createLinearGradient(x - 60, 0, x + 60, 0);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,240,200,0.05)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(x - 60, 0, 120, h);
}

/* ---------------- Desert ---------------- */
function drawDesert(ctx, w, h) {
  sky(ctx, w, h, [[0, '#3b2a63'], [0.3, '#c4566b'], [0.55, '#f6a65a'], [0.7, '#fbd48a'], [0.7, '#e2a15a'], [1, '#a8602f']]);
  stars(ctx, w, h, 40, 21, 0.25);
  const sunX = w * 0.7, sunY = h * 0.62;
  const sg = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, w * 0.45);
  sg.addColorStop(0, 'rgba(255,240,190,0.95)'); sg.addColorStop(0.25, 'rgba(255,200,120,0.5)'); sg.addColorStop(1, 'rgba(255,160,90,0)');
  ctx.fillStyle = sg; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#fff3c4'; ctx.beginPath(); ctx.arc(sunX, sunY, w * 0.07, 0, 7); ctx.fill();
  const dune = (baseY, amp, col, seed) => {
    const r = rnd(seed);
    const ph = r() * 6, f = 1.2 + r();
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 6) ctx.lineTo(x, baseY + Math.sin(x / w * Math.PI * f + ph) * amp + Math.sin(x / w * 9 + ph) * amp * 0.12);
    ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
  };
  dune(h * 0.7, 18, '#d98e4e', 3);
  dune(h * 0.78, 22, '#c0733a', 8);
  dune(h * 0.87, 26, '#9a5428', 13);
  dune(h * 0.95, 14, '#7a3f1d', 17);
  // camel caravan silhouette
  ctx.fillStyle = '#4a2410';
  for (let i = 0; i < 3; i++) {
    const cx = w * 0.18 + i * 26, cy = h * 0.745 - i * 1;
    ctx.fillRect(cx, cy, 14, 4); ctx.beginPath(); ctx.arc(cx + 5, cy - 1, 3.5, 0, 7); ctx.fill();
    ctx.fillRect(cx + 1, cy + 4, 1.5, 6); ctx.fillRect(cx + 11, cy + 4, 1.5, 6); ctx.fillRect(cx + 13, cy - 7, 2, 8);
  }
}

/* ---------------- Lanterns (Ramadan) ---------------- */
function drawLanternsBg(ctx, w, h) {
  sky(ctx, w, h, [[0, '#120a33'], [0.5, '#2c1458'], [1, '#5a1f5e']]);
  stars(ctx, w, h, 110, 31, 0.8);
  // crescent moon
  const mx = w * 0.8, my = h * 0.11, mr = w * 0.06;
  ctx.save();
  ctx.beginPath(); ctx.arc(mx, my, mr, 0, 7); ctx.clip();
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath(); ctx.rect(mx - mr, my - mr, mr * 2, mr * 2); ctx.arc(mx + mr * 0.45, my - mr * 0.1, mr * 0.88, 0, 7);
  ctx.fill('evenodd');
  ctx.restore();
  // mosque skyline
  ctx.fillStyle = '#0a0620';
  const gy = h * 0.93;
  ctx.fillRect(0, gy, w, h - gy);
  const dome = (x, rr) => { ctx.beginPath(); ctx.arc(x, gy, rr, Math.PI, 0); ctx.fill(); ctx.fillRect(x - 1, gy - rr - 10, 2, 10); };
  dome(w * 0.3, 26); dome(w * 0.62, 34); dome(w * 0.86, 20);
  const minaret = (x, hh) => { ctx.fillRect(x - 4, gy - hh, 8, hh); ctx.beginPath(); ctx.moveTo(x - 6, gy - hh); ctx.lineTo(x, gy - hh - 16); ctx.lineTo(x + 6, gy - hh); ctx.fill(); };
  minaret(w * 0.1, 70); minaret(w * 0.5, 54); minaret(w * 0.95, 60);
}
function dynLanterns(ctx, w, h, t) {
  const spots = [[0.08, 0.0, 0.16], [0.26, 0, 0.1], [0.45, 0, 0.19], [0.63, 0, 0.12], [0.9, 0, 0.17], [0.34, 0, 0.3], [0.78, 0, 0.27]];
  const cols = ['#ffb347', '#ff6f91', '#ffd166', '#f9844a', '#ff9e00', '#ff5d8f', '#ffc857'];
  spots.forEach(([px, , len], i) => {
    const sway = Math.sin(t * 1.1 + i * 1.9) * 5;
    const x = w * px + sway, y = h * len + 20;
    ctx.strokeStyle = 'rgba(255,230,180,0.5)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(w * px, 0); ctx.lineTo(x, y - 14); ctx.stroke();
    const glow = 0.75 + 0.25 * Math.sin(t * 3 + i);
    const g = ctx.createRadialGradient(x, y, 2, x, y, 38);
    g.addColorStop(0, 'rgba(255,200,120,' + 0.55 * glow + ')'); g.addColorStop(1, 'rgba(255,160,80,0)');
    ctx.fillStyle = g; ctx.fillRect(x - 40, y - 40, 80, 80);
    ctx.fillStyle = cols[i];
    ctx.beginPath(); ctx.ellipse(x, y, 11, 16, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#5b2a0b'; ctx.fillRect(x - 6, y - 18, 12, 4); ctx.fillRect(x - 5, y + 14, 10, 4);
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.ellipse(x - 3, y - 4, 3, 7, 0, 0, 7); ctx.fill();
  });
}

export const THEMES = [
  { id: 'dubai',    name: 'Dubai Skyline', price: 0,   drawStatic: drawDubai,       drawDynamic: dynDubai,    accent: '#f2b36b' },
  { id: 'metro',    name: 'Metro Line',    price: 150, drawStatic: drawMetro,       drawDynamic: dynMetro,    accent: '#e1251b' },
  { id: 'desert',   name: 'Desert Dusk',   price: 300, drawStatic: drawDesert,      drawDynamic: null,        accent: '#f6a65a' },
  { id: 'lanterns', name: 'Lanterns',      price: 500, drawStatic: drawLanternsBg,  drawDynamic: dynLanterns, accent: '#ffb347' },
];
export const getTheme = (id) => THEMES.find((t) => t.id === id) || THEMES[0];

/** Draw a small preview of a theme into a canvas element (used by the shop). */
export function drawPreview(canvas, theme) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth || 120, h = canvas.clientHeight || 150;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  theme.drawStatic(ctx, w, h);
  if (theme.drawDynamic) theme.drawDynamic(ctx, w, h, 1.2);
}
