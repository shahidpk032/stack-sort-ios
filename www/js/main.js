/**
 * Stack Sort - controller: wires game logic, renderer, audio, ads, storage and the DOM screens.
 */
import {
  COLS, TRIPS, DAILY_GOAL, createGame, difficulty, canPlace, placePiece, findClears, applyClears,
  stepPoints, reviveClear, swapTray, dealTray, trayEmpty, hasMove, fitsAnywhere, coinsFor,
  dailyStatus, addDays, ymd, hashString,
} from './game.js';
import { store, loadProfile, saveProfile } from './storage.js';
import * as audio from './audio.js';
import { Ads } from './ads.js';
import { Renderer, drawBlock } from './render.js';
import { THEMES, getTheme, drawPreview } from './themes.js';

const $ = (s) => document.querySelector(s);
const FAST = false;                                    // iOS build: test-only ?fast flag removed
const today = () => ymd();                             // iOS build: test-only ?today flag removed
const sleep = (ms) => new Promise((r) => setTimeout(r, FAST ? 1 : ms));
const fmt = (n) => Math.round(n).toLocaleString('en-US');

let profile = loadProfile();
let state = null;       // current game (JSON-serialisable, see game.js)
let busy = false;       // true while a move / cascade is playing
const SWAPS_PER_GAME = 3; // v1.0: swap is free (no ads), so it is limited to 3 per game
let gen = 0;            // bumped on every new game so stale async work can stop
let screen = 'menu';

const renderer = new Renderer($('#board'));
renderer.fast = FAST;

/* =============================== small helpers =============================== */
let toastTimer = 0;
function toast(msg, ms = 2000) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}
function haptic(pattern) {
  if (profile.vibrate && navigator.vibrate) { try { navigator.vibrate(pattern); } catch { /* unsupported */ } }
}
const openOverlay = (id) => { $('#' + id).classList.add('open'); syncBanner(); };
const closeOverlay = (id) => { $('#' + id).classList.remove('open'); syncBanner(); };
const anyOverlayOpen = () => !!document.querySelector('.overlay.open');
function syncBanner() { Ads.setBanner(screen === 'menu' || $('#screen-over').classList.contains('open')); }

function showScreen(name) {
  screen = name;
  $('#screen-menu').classList.toggle('active', name === 'menu');
  $('#screen-game').classList.toggle('active', name === 'game');
  if (name === 'game') { renderer.resize(); renderer.start(); } else renderer.stop();
  syncBanner();
}

function setMuteIcons() {
  document.querySelectorAll('#btn-mute use, #menu-mute use').forEach((u) => u.setAttribute('href', profile.muted ? '#i-mute' : '#i-sound'));
}

/* =============================== menu =============================== */
function drawLogo() {
  const cv = $('#logo-canvas'), ctx = cv.getContext('2d');
  const cs = 24, heights = [2, 4, 3, 5, 2, 3], pattern = [0, 1, 2, 3, 4, 5, 2, 0, 3, 1, 5, 4, 1, 3, 0, 2, 4, 5, 0, 1, 2, 3, 4, 5, 3, 0, 1, 4, 2, 5];
  ctx.clearRect(0, 0, cv.width, cv.height);
  const x0 = (cv.width - cs * COLS) / 2;
  let k = 0;
  heights.forEach((h, c) => { for (let r = 0; r < h; r++) drawBlock(ctx, x0 + c * cs, cv.height - (r + 1) * cs - 4, cs, pattern[k++ % pattern.length]); });
}

function dailyView() {
  const d = profile.daily, t = today();
  const status = dailyStatus(d, t);
  return { status, streak: status === 'new' ? 0 : d.streak, best: d.best[t] || 0 };
}

function refreshMenu() {
  $('#menu-coins').textContent = fmt(profile.coins);
  $('#menu-best').textContent = fmt(profile.best);
  const saved = store.get('save', null);
  const canContinue = !!(state && !state.over) || !!(saved && !saved.over);
  const cont = state && !state.over ? state : saved;
  $('#btn-continue').hidden = !canContinue;
  if (canContinue) $('#continue-info').textContent = (cont.mode === 'daily' ? 'daily' : cont.mode === 'commute' ? cont.tripMin + ' min trip' : 'classic') + ' \u00b7 score ' + fmt(cont.score);
  const dv = dailyView();
  $('#daily-streak b').textContent = dv.streak;
  $('#daily-info').textContent = {
    done: 'Completed today \u00b7 best ' + fmt(dv.best) + ' (tap to retry)',
    alive: 'Play today to keep your streak',
    savable: 'Your streak is at risk!',
    new: 'Same deal for everyone, every day',
  }[dv.status];
  const save = $('#btn-save-streak');
  save.hidden = dv.status !== 'savable';
  if (!save.hidden) {
    $('#save-streak-info').textContent = 'Keep your ' + profile.daily.streak + '-day streak going';
    if (!save.dataset.logged) { Ads.logOpportunity('rewarded_save_streak', { outcome: 'offered' }); save.dataset.logged = '1'; }
  } else delete save.dataset.logged;
  $('#opt-vibrate').checked = !!profile.vibrate;
  setMuteIcons();
}

function goMenu() {
  saveGame();
  showScreen('menu');
  refreshMenu();
}

/* =============================== game lifecycle =============================== */
function modeOpts(s) {
  return { mode: s.mode, tripMin: s.tripMin, date: s.mode === 'daily' ? today() : '' };
}

function startGame(opts) {
  gen++;
  busy = false;
  ['screen-over', 'modal-arrival', 'screen-shop', 'screen-commute'].forEach((id) => $('#' + id).classList.remove('open'));
  // Daily puzzle: the seed comes from the date, so everyone gets the same deals that day.
  state = createGame(opts.mode === 'daily' ? { ...opts, seed: hashString('stacksort-daily-' + opts.date) } : opts);
  state.bestBefore = state.mode === 'daily' ? profile.daily.best[state.date] || 0 : profile.best;
  attach();
  renderer.trayDealt();
  saveGame();
  if (!profile.seenHowTo) { profile.seenHowTo = true; saveProfile(profile); openOverlay('modal-howto'); } // first run only
}

/** Hook a (new or resumed) state up to the renderer and show the game screen. */
function attach() {
  renderer.setState(state);
  pickSelected();
  showScreen('game');
  updateHud();
  syncSwap();
}

async function resumeGame(fromReload = false) {
  if (!(state && !state.over)) {
    state = store.get('save', null);
    if (!state) return;
  }
  gen++;
  busy = true;
  const g = gen;
  attach();
  if (fromReload) toast('Welcome back - game resumed');
  // If the page was saved mid-cascade, finish any pending clears / deal / game over check.
  await resolveCascade(g);
  if (g !== gen) return;
  await afterMove(g);
  if (g === gen) busy = false;
}

function pickSelected() {
  const cur = state.tray[state.selected];
  if (!(cur && fitsAnywhere(state, cur))) {
    const fit = state.tray.findIndex((p) => p && fitsAnywhere(state, p));
    state.selected = fit >= 0 ? fit : Math.max(0, state.tray.findIndex((p) => p));
  }
  renderer.selected = state.selected;
}

function saveGame() {
  if (state && !state.over) store.set('save', state);
  saveProfile(profile);
}

/* =============================== moves =============================== */
async function tryPlace(idx, c) {
  if (busy || !state || state.over || screen !== 'game') return false;
  const piece = state.tray[idx];
  if (!piece) return false;
  if (!canPlace(state, piece, c)) {
    renderer.invalidDrop(c);
    renderer.shakeTray(idx);
    audio.sfx.invalid();
    haptic(40);
    return false;
  }
  busy = true;
  const g = gen;
  try {
    const row = placePiece(state, idx, c);
    renderer.dropBlocks(c, row, piece.length);
    audio.sfx.drop();
    haptic(8);
    updateHud();
    await renderer.settle();
    if (g !== gen) return true;
    await sleep(40);
    await resolveCascade(g);
    if (g !== gen) return true;
    await afterMove(g);
  } finally {
    if (g === gen) { busy = false; syncSwap(); }
  }
  return true;
}

/** Repeatedly find clears, flash, remove, let blocks fall; the step number is the combo multiplier. */
async function resolveCascade(g) {
  let step = 0;
  for (;;) {
    const res = findClears(state);
    if (!res.cells.length) break;
    step++;
    const pts = stepPoints(res.cells.length, step);
    const mid = res.cells.reduce((a, cell) => {
      const p = renderer.cellCenter(cell.c, cell.r);
      return { x: a.x + p.x / res.cells.length, y: a.y + p.y / res.cells.length };
    }, { x: 0, y: 0 });
    renderer.flashCells(res.cells);
    audio.sfx.clear(step);
    if (step >= 2) { audio.sfx.combo(step); haptic([18, 28, 36]); } else haptic(14);
    if (step >= 2) { showCombo(step); renderer.shake(2 + step * 2.2); }
    else if (res.cells.length >= 5) renderer.shake(2);
    await sleep(300);
    if (g !== gen) return;
    renderer.burst(res.cells, step >= 2 ? 12 : 8);
    const falls = applyClears(state, res.cells);
    renderer.applyFalls(falls);
    addScore(pts);
    state.maxCombo = Math.max(state.maxCombo, step);
    renderer.floatText('+' + fmt(pts) + (step > 1 ? '  x' + step : ''), mid.x, mid.y, step > 1 ? '#ffd45e' : '#ffffff', 22 + Math.min(step, 5) * 2);
    if (res.rowClears) renderer.floatText('ROW!', mid.x, mid.y - 30, '#7dffd6', 20);
    await renderer.settle();
    if (g !== gen) return;
    await sleep(90);
  }
}

function showCombo(step) {
  const el = $('#combo-text');
  const extra = step >= 5 ? 'INCREDIBLE' : step >= 4 ? 'AMAZING' : step >= 3 ? 'GREAT' : 'NICE';
  el.innerHTML = 'COMBO x' + step + '<small>' + extra + '</small>';
  el.classList.remove('pop');
  void el.offsetWidth;
  el.classList.add('pop');
}

function addScore(pts) {
  state.score += pts;
  if (state.mode !== 'daily' && state.score > profile.best) profile.best = state.score;
  if (state.mode === 'daily') profile.daily.best[state.date] = Math.max(profile.daily.best[state.date] || 0, state.score);
  const d = difficulty(state.score);
  if (d.level > state.level) {
    state.level = d.level;
    toast('Level ' + d.level + ' - ' + d.colors + ' colours' + (d.stack ? ', ' + Math.round(d.stack * 100) + '% two-block stacks' : ''), 2600);
  }
  if (state.mode === 'daily' && !state.dailyDone && state.score >= DAILY_GOAL) completeDaily();
  if (state.mode === 'commute' && !state.tripTargetSeen && state.score >= TRIPS[state.tripMin].target) {
    state.tripTargetSeen = true;
    toast('Target reached! Bonus is waiting when you arrive', 2600);
  }
  const el = $('#score');
  el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
  updateHud();
}

async function afterMove(g) {
  if (trayEmpty(state)) {
    state.tray = dealTray(state);
    renderer.trayDealt();
    Ads.logOpportunity('rewarded_swap', { outcome: 'offered' });
  }
  pickSelected();
  updateHud();
  if (!hasMove(state)) { await gameOver(g); return; }
  saveGame();
}

/* =============================== game over / results =============================== */
function settleCoins() {
  const target = coinsFor(state) * (state.doubled ? 2 : 1);
  profile.coins += target - state.coinsPaid;
  state.coinsPaid = target;
}

function payTripBonuses(alive) {
  const cfg = TRIPS[state.tripMin];
  let a = 0, t = 0;
  if (alive && !state.tripAlivePaid) { a = cfg.aliveBonus; state.tripAlivePaid = true; }
  if (state.score >= cfg.target && !state.tripTargetPaid) { t = cfg.targetBonus; state.tripTargetPaid = true; }
  profile.coins += a + t;
  return { a, t };
}

function completeDaily() {
  if (state.dailyDone) return;
  state.dailyDone = true;
  const d = profile.daily, t = state.date;
  if (d.last !== t) {
    d.streak = d.last === addDays(t, -1) ? d.streak + 1 : 1;
    d.last = t;
    toast('Daily complete! ' + d.streak + '-day streak', 2600);
    audio.sfx.win();
  }
  const keys = Object.keys(d.best).sort();
  while (keys.length > 14) delete d.best[keys.shift()];
  saveProfile(profile);
}

async function gameOver(g) {
  state.over = true;
  if (!state.counted) {
    state.counted = true;
    profile.games++;
    Ads.registerGameOver();
  }
  settleCoins();
  if (state.mode === 'commute' && !state.tripDone) payTripBonuses(false);
  if (state.mode === 'daily') completeDaily();
  store.remove('save');
  saveProfile(profile);
  updateHud();
  audio.sfx.over();
  haptic([60, 40, 120]);
  renderer.shake(7);
  await sleep(750);
  if (g !== gen) return;
  showResults();
}

function showResults() {
  const newBest = state.score > state.bestBefore && state.score > 0;
  $('#over-title').textContent = state.mode === 'commute' && !state.tripDone ? 'Trip interrupted' : state.mode === 'daily' ? 'Daily complete' : 'Game Over';
  $('#over-score').textContent = fmt(state.score);
  const b = $('#over-best');
  b.textContent = newBest ? 'NEW BEST!' : 'BEST ' + fmt(state.mode === 'daily' ? Math.max(state.bestBefore, state.score) : profile.best);
  b.classList.toggle('new', newBest);
  const earned = state.coinsPaid;
  $('#over-coins').textContent = '+' + fmt(earned);
  $('#over-combo').textContent = 'x' + Math.max(1, state.maxCombo);
  $('#over-cleared').textContent = fmt(state.cleared);
  const notes = [];
  if (state.mode === 'daily') notes.push('Streak: ' + profile.daily.streak + ' day' + (profile.daily.streak === 1 ? '' : 's') + '. Come back tomorrow for a new puzzle.');
  if (state.mode === 'commute') notes.push(state.tripDone ? 'You arrived and earned trip bonuses.' : 'Hit ' + fmt(TRIPS[state.tripMin].target) + ' for the target bonus.');
  $('#over-note').textContent = notes.join(' ');
  const rev = $('#btn-revive');
  rev.hidden = state.reviveUsed;
  const dbl = $('#btn-double');
  dbl.hidden = state.doubled || earned <= 0;
  $('#double-info').textContent = '+' + fmt(earned) + ' coins';
  if (!rev.hidden) Ads.logOpportunity('rewarded_revive', { outcome: 'offered' });
  if (!dbl.hidden) Ads.logOpportunity('rewarded_double_coins', { outcome: 'offered' });
  openOverlay('screen-over');
}

let leaving = false;
async function leaveResults(next) {
  if (leaving) return;
  leaving = true;
  try {
    await Ads.maybeInterstitial(profile.games);
    closeOverlay('screen-over');
    next();
  } finally { leaving = false; }
}

async function doRevive() {
  if (busy && !state.over) return;
  const ok = await Ads.showRewarded('revive');
  if (!ok) return;
  closeOverlay('screen-over');
  const g = gen;
  busy = true;
  state.over = false;
  const removed = reviveClear(state);
  for (let c = 0; c < COLS; c++) renderer.removeTop(c, removed.filter((x) => x.c === c).length);
  renderer.burst(removed, 6);
  renderer.shake(6);
  audio.sfx.revive();
  haptic([30, 30, 60]);
  toast('Revived! Top 2 rows cleared', 1800);
  updateHud();
  await sleep(350);
  await resolveCascade(g);
  if (g !== gen) return;
  await afterMove(g);
  if (g === gen) { busy = false; syncSwap(); }
}

async function doDouble() {
  const ok = await Ads.showRewarded('double_coins');
  if (!ok) return;
  state.doubled = true;
  settleCoins();
  saveProfile(profile);
  audio.sfx.coin();
  $('#over-coins').textContent = '+' + fmt(state.coinsPaid) + ' (x2)';
  $('#btn-double').hidden = true;
  updateHud();
}

async function doSwap() {
  if (busy || !state || state.over || Ads.isBusy) return;
  if ((state.swapsLeft ?? SWAPS_PER_GAME) <= 0) { toast('No swaps left this game', 1400); return; }
  busy = true;
  const g = gen;
  syncSwap();
  try {
    const ok = await Ads.showRewarded('swap');
    if (!ok || g !== gen) return;
    state.swapsLeft = (state.swapsLeft ?? SWAPS_PER_GAME) - 1;
    swapTray(state);
    renderer.trayDealt();
    audio.sfx.revive();
    pickSelected();
    toast('Pieces swapped - ' + state.swapsLeft + ' left this game', 1200);
    if (!hasMove(state)) await gameOver(g); else saveGame();
  } finally {
    if (g === gen) { busy = false; syncSwap(); updateHud(); }
  }
}

/* =============================== HUD =============================== */
function updateHud() {
  if (!state) return;
  $('#score').textContent = fmt(state.score);
  const gap = $('#best-gap');
  const best = state.bestBefore;
  if (state.score > best && state.score > 0) { gap.textContent = best > 0 ? 'New best! +' + fmt(state.score - best) : 'Setting your first best!'; gap.classList.add('new'); }
  else {
    gap.classList.remove('new');
    gap.textContent = best > 0 ? 'Best ' + fmt(best) + ' \u00b7 ' + fmt(best - state.score) + ' to beat your best' : 'Play to set your first best';
  }
  const d = difficulty(state.score);
  $('#level-label').textContent = 'Level ' + d.level + ' \u00b7 ' + d.colors + ' colours' + (d.stack ? ' \u00b7 stacks' : '');
  $('#mode-label').textContent = state.mode === 'classic' ? 'Classic \u00b7 endless' : state.mode === 'commute' ? 'Commute \u00b7 ' + state.tripMin + ' min' : 'Daily \u00b7 ' + state.date;
  $('#game-coins').textContent = fmt(profile.coins);
  const trip = $('#trip');
  trip.hidden = state.mode !== 'commute';
  if (state.mode === 'commute') updateTrip();
}

function updateTrip() {
  const total = state.tripMin * 60000;
  const pct = Math.min(1, state.tripElapsedMs / total) * 100;
  $('#trip-fill').style.width = pct + '%';
  $('#trip-train').style.left = pct + '%';
  const left = Math.max(0, Math.ceil((total - state.tripElapsedMs) / 1000));
  $('#trip-left').textContent = state.tripDone ? 'Arrived' : Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0') + ' left';
  $('#trip-target').textContent = 'Target ' + fmt(TRIPS[state.tripMin].target) + (state.tripTargetSeen ? ' - reached' : '');
}

function syncSwap() {
  const b = $('#btn-swap');
  const left = state ? (state.swapsLeft ?? SWAPS_PER_GAME) : SWAPS_PER_GAME;
  b.disabled = !state || state.over || busy || left <= 0;
  $('#swap-left').textContent = left + ' left';
  $('#btn-restart').disabled = busy && !!state && !state.over;
}

/* Commute clock: counts only while the game screen is visible, not paused by overlays. */
let lastTick = performance.now();
setInterval(() => {
  const now = performance.now();
  const dt = Math.min(now - lastTick, 1000);
  lastTick = now;
  if (!state || state.over || screen !== 'game' || document.hidden || anyOverlayOpen()) return;
  if (state.mode === 'commute' && !state.tripDone) {
    state.tripElapsedMs += dt;
    updateTrip();
    if (state.tripElapsedMs >= state.tripMin * 60000) arrive();
  }
}, 250);

function arrive() {
  if (state.tripDone) return;
  state.tripDone = true;
  const { a, t } = payTripBonuses(!state.over);
  saveProfile(profile);
  saveGame();
  updateHud();
  audio.sfx.win();
  haptic([40, 40, 40, 40, 90]);
  $('#arrival-title').textContent = "You've arrived!";
  $('#arrival-body').textContent = 'Trip complete - score ' + fmt(state.score) + '. Target was ' + fmt(TRIPS[state.tripMin].target) + '.';
  $('#arrival-alive').textContent = '+' + a;
  $('#arrival-target').textContent = '+' + t;
  openOverlay('modal-arrival');
}

/* =============================== input =============================== */
const cv = $('#board');
let press = null;  // { type:'tray'|'col', idx|col, sx, sy, moved }

cv.addEventListener('contextmenu', (e) => e.preventDefault());
cv.addEventListener('pointerdown', (e) => {
  audio.unlock();
  if (busy || !state || state.over || anyOverlayOpen()) return;
  const p = renderer.toLocal(e);
  const slot = renderer.slotAt(p.x, p.y);
  if (slot >= 0 && state.tray[slot]) {
    press = { type: 'tray', idx: slot, sx: p.x, sy: p.y, moved: false };
    state.selected = slot; renderer.selected = slot;
    audio.sfx.tap();
    try { cv.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  } else {
    const c = renderer.colAt(p.x, p.y);
    if (c >= 0) press = { type: 'col', col: c, sx: p.x, sy: p.y, moved: false };
  }
});
cv.addEventListener('pointermove', (e) => {
  const p = renderer.toLocal(e);
  if (press && press.type === 'tray') {
    if (!press.moved && Math.hypot(p.x - press.sx, p.y - press.sy) > 10) press.moved = true;
    if (press.moved) { renderer.drag = { idx: press.idx, x: p.x, y: p.y }; renderer.hoverCol = renderer.colAt(p.x, p.y); }
  } else if (e.pointerType === 'mouse' && !busy) renderer.hoverCol = renderer.colAt(p.x, p.y);
});
function endPress(e, cancelled) {
  const p = renderer.toLocal(e);
  const pr = press;
  press = null;
  renderer.drag = null;
  renderer.hoverCol = e.pointerType === 'mouse' ? renderer.colAt(p.x, p.y) : -1;
  if (!pr || cancelled || !state || state.over) return;
  if (pr.type === 'tray' && pr.moved) {
    const c = renderer.colAt(p.x, p.y);
    if (c >= 0) tryPlace(pr.idx, c);
  } else if (pr.type === 'col') {
    const c = renderer.colAt(p.x, p.y);
    if (c === pr.col) tryPlace(state.selected, c);
  }
}
cv.addEventListener('pointerup', (e) => endPress(e, false));
cv.addEventListener('pointercancel', (e) => endPress(e, true));
cv.addEventListener('pointerleave', (e) => { if (!press) renderer.hoverCol = -1; });
document.addEventListener('pointerdown', () => audio.unlock(), { once: true });

/* =============================== buttons =============================== */
function toggleMute() {
  profile.muted = !profile.muted;
  audio.setMuted(profile.muted);
  setMuteIcons();
  saveProfile(profile);
  if (!profile.muted) { audio.unlock(); audio.sfx.tap(); }
}
$('#btn-mute').onclick = toggleMute;
$('#menu-mute').onclick = toggleMute;
$('#opt-vibrate').onchange = (e) => { profile.vibrate = e.target.checked; saveProfile(profile); if (profile.vibrate) haptic(30); };

$('#btn-play').onclick = () => { audio.unlock(); startGame({ mode: 'classic' }); };
$('#btn-continue').onclick = () => { audio.unlock(); resumeGame(); };
$('#btn-commute').onclick = () => openOverlay('screen-commute');
document.querySelectorAll('.trip-btn').forEach((b) => {
  b.onclick = () => { audio.unlock(); startGame({ mode: 'commute', tripMin: Number(b.dataset.min) }); };
});
let dailyArmed = false;
$('#btn-daily').onclick = () => {
  audio.unlock();
  if (dailyView().status === 'savable' && !dailyArmed) {
    dailyArmed = true;
    toast("Streak at risk! Tap 'Save your streak' - or tap Daily again to restart it at 1", 3800);
    setTimeout(() => { dailyArmed = false; }, 4000);
    return;
  }
  startGame({ mode: 'daily', date: today() });
};
$('#btn-save-streak').onclick = async () => {
  const ok = await Ads.showRewarded('save_streak');
  if (!ok) return;
  profile.daily.last = addDays(today(), -1);   // pretend yesterday was played, so today continues the streak
  saveProfile(profile);
  audio.sfx.win();
  toast('Streak saved! Play today\'s puzzle to keep it', 2600);
  refreshMenu();
};
$('#btn-shop').onclick = () => { renderShop(); openOverlay('screen-shop'); drawShopPreviews(); };
$('#btn-help').onclick = () => openOverlay('modal-howto');
$('#btn-howto-ok').onclick = () => { profile.seenHowTo = true; saveProfile(profile); closeOverlay('modal-howto'); };
document.querySelectorAll('[data-close]').forEach((b) => { b.onclick = () => { closeOverlay(b.dataset.close); if (screen === 'menu') refreshMenu(); }; });

$('#btn-home').onclick = goMenu;
$('#btn-swap').onclick = doSwap;
let restartArmed = 0;
$('#btn-restart').onclick = () => {
  if (busy) return;
  const btn = $('#btn-restart');
  if (!restartArmed) {
    btn.classList.add('armed');
    btn.querySelector('span').textContent = 'Tap again';
    restartArmed = setTimeout(resetRestart, 2200);
    return;
  }
  resetRestart();
  startGame(modeOpts(state));
};
function resetRestart() {
  clearTimeout(restartArmed); restartArmed = 0;
  $('#btn-restart').classList.remove('armed');
  $('#btn-restart span').textContent = 'Restart';
}

$('#btn-again').onclick = () => leaveResults(() => startGame(modeOpts(state)));
$('#btn-over-menu').onclick = () => leaveResults(() => { showScreen('menu'); refreshMenu(); });
$('#btn-revive').onclick = doRevive;
$('#btn-double').onclick = doDouble;
$('#btn-arrival-keep').onclick = () => closeOverlay('modal-arrival');
$('#btn-arrival-done').onclick = () => { closeOverlay('modal-arrival'); goMenu(); };

/* =============================== shop =============================== */
function renderShop() {
  $('#shop-coins').textContent = fmt(profile.coins);
  const grid = $('#shop-grid');
  grid.innerHTML = '';
  for (const t of THEMES) {
    const owned = profile.themes.includes(t.id);
    const card = document.createElement('div');
    card.className = 'theme-card' + (profile.theme === t.id ? ' selected' : '');
    card.innerHTML = '<canvas data-theme="' + t.id + '"></canvas><div class="name">' + t.name + '</div>';
    const btn = document.createElement('button');
    btn.className = 'btn' + (owned ? '' : ' bonus');
    if (profile.theme === t.id) { btn.textContent = 'Selected'; btn.disabled = true; }
    else if (owned) btn.textContent = 'Use';
    else btn.innerHTML = '<span class="coin-dot"></span> ' + t.price;
    btn.onclick = () => {
      if (!owned) {
        if (profile.coins < t.price) { toast('Need ' + (t.price - profile.coins) + ' more coins'); audio.sfx.invalid(); haptic(40); return; }
        profile.coins -= t.price;
        profile.themes.push(t.id);
        audio.sfx.coin();
      }
      profile.theme = t.id;
      renderer.setTheme(t.id);
      saveProfile(profile);
      renderShop(); drawShopPreviews(); refreshMenu();
      if (!owned) toast(t.name + ' unlocked!');
    };
    card.appendChild(btn);
    grid.appendChild(card);
  }
}
function drawShopPreviews() {
  document.querySelectorAll('#shop-grid canvas').forEach((cnv) => drawPreview(cnv, getTheme(cnv.dataset.theme)));
}

/* =============================== lifecycle =============================== */
document.addEventListener('visibilitychange', () => { if (document.hidden) saveGame(); });
addEventListener('pagehide', saveGame);
addEventListener('resize', () => { if (screen === 'game') renderer.resize(); });
addEventListener('orientationchange', () => setTimeout(() => screen === 'game' && renderer.resize(), 250));

function boot() {
  audio.setMuted(profile.muted);
  renderer.setTheme(profile.theme);
  drawLogo();
  Ads.init();
  const saved = store.get('save', null);
  if (saved && !saved.over && Array.isArray(saved.cols) && saved.cols.length === COLS) {
    state = saved;
    resumeGame(true);
  } else { refreshMenu(); showScreen('menu'); }
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
  }
}

boot();
