/**
 * Stack Sort - pure game logic (no DOM, no canvas, no timers).
 * Everything here works on a plain JSON-serialisable "state" object so it can be
 * auto-saved to localStorage, resumed after a reload, and unit-tested headlessly.
 *
 * Cells are addressed as (c, r): c = column 0..5 (left to right), r = row 0..7 (bottom to top).
 * A column is an array of colour indices, bottom first.
 */

export const COLS = 6;
export const ROWS = 8;
export const RUN = 4; // vertical run length that clears
export const TRAY_SIZE = 3;
export const PALETTE_SIZE = 6;

/* ---------- Open difficulty curve (documented in README, shown in the HUD) ----------
 * Difficulty depends ONLY on the player's score. Deals are plain seeded random picks from the
 * currently active colours - nothing looks at the board to make a game end sooner or later. */
export const LEVELS = [
  { level: 1, from: 0,    colors: 4, stack: 0 },
  { level: 2, from: 300,  colors: 5, stack: 0.15 },
  { level: 3, from: 900,  colors: 5, stack: 0.28 },
  { level: 4, from: 1800, colors: 6, stack: 0.35 },
  { level: 5, from: 3500, colors: 6, stack: 0.45 },
];

export function difficulty(score) {
  let d = LEVELS[0];
  for (const l of LEVELS) if (score >= l.from) d = l;
  return d;
}

/* ---------- Commute mode config ---------- */
export const TRIPS = {
  5:  { target: 500,  aliveBonus: 30,  targetBonus: 40 },
  15: { target: 1500, aliveBonus: 80,  targetBonus: 100 },
  30: { target: 3000, aliveBonus: 150, targetBonus: 200 },
};
export const DAILY_GOAL = 400;

/* ---------- Seeded random ---------- */
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/* ---------- State ---------- */
export function createGame({ mode = 'classic', seed, tripMin = 0, date = '' } = {}) {
  const state = {
    v: 1,
    mode,                       // 'classic' | 'commute' | 'daily'
    seed: (seed ?? Math.floor(Math.random() * 4294967296)) >>> 0,
    date,                       // daily puzzle date (YYYY-MM-DD)
    tripMin,                    // commute duration in minutes (0 = none)
    tripElapsedMs: 0,
    tripDone: false,
    tripAlivePaid: false,
    tripTargetPaid: false,
    tripTargetSeen: false,
    bestBefore: 0,              // best score when this game started (for the "x to beat your best" gap)
    cols: Array.from({ length: COLS }, () => []),
    tray: [],
    dealIdx: 0,
    selected: 0,
    score: 0,
    maxCombo: 0,
    moves: 0,
    cleared: 0,
    over: false,
    reviveUsed: false,
    swapsLeft: 3,
    doubled: false,
    coinsPaid: 0,
    counted: false,             // game-over already counted in lifetime stats
    dailyDone: false,
    level: 1,
  };
  state.tray = dealTray(state);
  return state;
}

/** Deal a fresh tray of 3 pieces. A piece is an array of colours, bottom first (1 or 2 long). */
export function dealTray(state, count = TRAY_SIZE) {
  const d = difficulty(state.score);
  const rng = mulberry32((state.seed + Math.imul(state.dealIdx + 1, 7919)) >>> 0);
  state.dealIdx++;
  const pieces = [];
  for (let i = 0; i < count; i++) {
    const rStack = rng(), r1 = rng(), r2 = rng(), r3 = rng();
    const a = Math.floor(r1 * d.colors);
    if (rStack < d.stack) {
      const b = r3 < 0.35 ? a : Math.floor(r2 * d.colors); // same-colour pair is a bit more common
      pieces.push([a, b]);
    } else pieces.push([a]);
  }
  return pieces;
}

export const canPlace = (state, piece, c) => !!piece && state.cols[c].length + piece.length <= ROWS;
export const fitsAnywhere = (state, piece) => !!piece && state.cols.some((_, c) => canPlace(state, piece, c));
/** True when at least one remaining tray piece can still be placed somewhere. */
export const hasMove = (state) => state.tray.some((p) => fitsAnywhere(state, p));
export const trayEmpty = (state) => state.tray.every((p) => !p);

/** Place tray piece idx on column c. Returns the row where its first block landed, or -1. */
export function placePiece(state, idx, c) {
  const piece = state.tray[idx];
  if (!canPlace(state, piece, c)) return -1;
  const row = state.cols[c].length;
  for (const colour of piece) state.cols[c].push(colour);
  state.tray[idx] = null;
  state.moves++;
  return row;
}

/** Find every cell that currently belongs to a clear. */
export function findClears(state) {
  const key = new Set();
  const cells = [];
  let rowClears = 0, runClears = 0;
  const add = (c, r) => {
    const k = c * ROWS + r;
    if (!key.has(k)) { key.add(k); cells.push({ c, r, color: state.cols[c][r] }); }
  };
  for (let c = 0; c < COLS; c++) {
    const col = state.cols[c];
    let i = 0;
    while (i < col.length) {
      let j = i;
      while (j + 1 < col.length && col[j + 1] === col[i]) j++;
      if (j - i + 1 >= RUN) { runClears++; for (let r = i; r <= j; r++) add(c, r); }
      i = j + 1;
    }
  }
  const minH = Math.min(...state.cols.map((x) => x.length));
  for (let r = 0; r < minH; r++) {
    const colour = state.cols[0][r];
    if (state.cols.every((col) => col[r] === colour)) { rowClears++; for (let c = 0; c < COLS; c++) add(c, r); }
  }
  return { cells, rowClears, runClears };
}

/**
 * Remove cells and let blocks above fall. Returns, per affected column, the survivor mapping
 * [{from,to}] (so the renderer can animate the fall) and which rows were removed.
 */
export function applyClears(state, cells) {
  const byCol = new Map();
  for (const { c, r } of cells) {
    if (!byCol.has(c)) byCol.set(c, new Set());
    byCol.get(c).add(r);
  }
  const falls = [];
  for (const [c, rows] of byCol) {
    const col = state.cols[c];
    const map = [];
    const next = [];
    col.forEach((colour, from) => {
      if (!rows.has(from)) { map.push({ from, to: next.length }); next.push(colour); }
    });
    state.cols[c] = next;
    falls.push({ c, map, removed: [...rows] });
  }
  state.cleared += cells.length;
  return falls;
}

export const stepPoints = (cellCount, multiplier) => cellCount * 10 * multiplier;

/** Revive: remove the top 2 blocks of every column (the "top 2 rows"). Returns removed cells. */
export function reviveClear(state) {
  const removed = [];
  for (let c = 0; c < COLS; c++) {
    const col = state.cols[c];
    for (let k = 0; k < 2 && col.length; k++) {
      const r = col.length - 1;
      removed.push({ c, r, color: col.pop() });
    }
  }
  state.reviveUsed = true;
  return removed;
}

/** Swap: replace every remaining tray piece with a fresh one. */
export function swapTray(state) {
  const fresh = dealTray(state);
  state.tray = state.tray.map((p, i) => (p ? fresh[i] : null));
}

/**
 * Near-miss detection: for each column, the colour that would trigger a clear if ONE more block
 * of that colour were dropped on it (or -1). Used for the subtle column glow.
 */
export function nearMisses(state) {
  const out = new Array(COLS).fill(-1);
  for (let c = 0; c < COLS; c++) {
    const col = state.cols[c];
    const h = col.length;
    if (h >= ROWS) continue;
    if (h >= RUN - 1) {
      const t = col[h - 1];
      let ok = true;
      for (let k = 1; k < RUN - 1 && ok; k++) ok = col[h - 1 - k] === t;
      if (ok) { out[c] = t; continue; }
    }
    // row completion: all other columns already have the same colour at row h
    let colour = -2, ok = true;
    for (let k = 0; k < COLS && ok; k++) {
      if (k === c) continue;
      const v = state.cols[k][h];
      if (v === undefined) ok = false;
      else if (colour === -2) colour = v;
      else if (v !== colour) ok = false;
    }
    if (ok && colour >= 0) out[c] = colour;
  }
  return out;
}

export const coinsFor = (state) => Math.floor(state.score / 10) + state.maxCombo * 5;

export function dailyStatus(profileDaily, today) {
  const { last = '', streak = 0 } = profileDaily || {};
  if (last === today) return 'done';
  if (last === addDays(today, -1)) return streak > 0 ? 'alive' : 'new';
  if (last === addDays(today, -2) && streak > 0) return 'savable';
  return 'new';
}

/* ---------- Dates (local time, YYYY-MM-DD) ---------- */
export function ymd(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}
export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return ymd(new Date(y, m - 1, d + n));
}
