/**
 * ads.js - ALL ad logic lives in this one file.
 *
 * Right now every ad is a STUB: a 2-second "Ad playing" overlay that always rewards the player.
 * The rest of the game only talks to the small API exported at the bottom (Ads), so swapping in a
 * real SDK means editing this file only.
 *
 * ---------------------------------------------------------------------------------------------
 * TODO (Android / iOS via Capacitor + AdMob)
 *   1. npm i @capacitor-community/admob   (or @capacitor-firebase/... / your preferred AdMob plugin)
 *   2. In init():  await AdMob.initialize({ initializeForTesting: true });
 *   3. Replace the AD_UNITS test ids below with your real AdMob unit ids (Android + iOS differ).
 *   4. Implement the three "TODO(AdMob)" blocks: showBanner / showInterstitial / showRewardedVideo.
 *   5. Add NSUserTrackingUsageDescription + GADApplicationIdentifier (iOS) and the AdMob APP ID meta-data
 *      (Android), and show the UMP consent form for EEA/UK users before the first ad request.
 *
 * TODO (Web build: Google H5 Games Ads / AdSense for Games)
 *   - Add the adsbygoogle.js (AdSense) or the H5 Games Ads tag to index.html, then call
 *     adBreak({ type: 'reward' | 'next' | 'start', beforeReward, adDismissed, adBreakDone }) in the
 *     matching "TODO(H5)" blocks below. NOTE: this prototype has no CDN dependencies on purpose
 *     so it works offline - only add the tag in the online/web release build.
 *   - H5 Games Ads needs approval; AdSense for Games needs an approved site.
 * ---------------------------------------------------------------------------------------------
 */
import { store } from './storage.js';

const CONFIG = {
  stubDurationMs: 2000,           // simulated ad length
  interstitialEveryGameOvers: 3,  // show after every 3rd game over...
  noInterstitialUntilGames: 2,    // ...never during a new player's first 2 games...
  interstitialMinGapMs: 90 * 1000 // ...and never closer than 90 seconds apart
};

// TODO(AdMob): replace with real unit ids. These are Google's public TEST ids.
const AD_UNITS = {
  android: {
    banner: 'ca-app-pub-3940256099942544/6300978111',
    interstitial: 'ca-app-pub-3940256099942544/1033173712',
    rewarded: 'ca-app-pub-3940256099942544/5224354917',
  },
  ios: {
    banner: 'ca-app-pub-3940256099942544/2934735716',
    interstitial: 'ca-app-pub-3940256099942544/4411468910',
    rewarded: 'ca-app-pub-3940256099942544/1712485313',
  },
};
void AD_UNITS; // referenced by the TODO blocks below

/** Rewarded placements this game offers. */
export const PLACEMENTS = {
  revive: 'Revive: clear the top 2 rows',
  swap: 'Swap the 3 tray pieces',
  double_coins: 'Double the coins from this game',
  save_streak: 'Save the daily streak',
};

let persisted = store.get('ads', null) || { counters: {}, gameOversSinceInterstitial: 0, lastInterstitialAt: 0 };
let overlayBusy = false;

const persist = () => store.set('ads', persisted);
const $ = (id) => document.getElementById(id);

/** Overridable clock so tests can fast-forward the 90 s rule. */
export const clock = { now: () => Date.now() };

/** Analytics-style counter of ad opportunities, printed to the console. */
function logOpportunity(type, detail = {}) {
  const key = type + (detail.outcome ? ':' + detail.outcome : '');
  persisted.counters[key] = (persisted.counters[key] || 0) + 1;
  persist();
  // TODO: forward to your analytics SDK (Firebase Analytics: logEvent('ad_opportunity', {...})).
  console.log('[ads] opportunity', type, detail, 'counters=', JSON.stringify(persisted.counters));
}

/** The shared fake-ad overlay. Resolves when the "ad" finishes. */
function playFakeAd(kind, label) {
  return new Promise((resolve) => {
    const ov = $('ad-overlay');
    if (!ov) return resolve(true);
    overlayBusy = true;
    $('ad-kind').textContent = kind;
    $('ad-label').textContent = label;
    ov.classList.add('open');
    let left = CONFIG.stubDurationMs;
    const tick = 100;
    const bar = $('ad-bar');
    const timer = setInterval(() => {
      left -= tick;
      const pct = Math.min(100, ((CONFIG.stubDurationMs - left) / CONFIG.stubDurationMs) * 100);
      if (bar) bar.style.width = pct + '%';
      $('ad-count').textContent = Math.max(0, Math.ceil(left / 1000)) + 's';
      if (left <= 0) {
        clearInterval(timer);
        ov.classList.remove('open');
        overlayBusy = false;
        resolve(true);
      }
    }, tick);
  });
}

export const Ads = {
  config: CONFIG,
  clock,            // tests can override clock.now to fast-forward the 90 s rule

  init() {
    // TODO(AdMob): await AdMob.initialize({ initializeForTesting: true });  // + consent (UMP) first
    // TODO(AdMob): preload the next interstitial and rewarded ad here so they are ready offline/in tunnels:
    //   await AdMob.prepareInterstitial({ adId: AD_UNITS[platform].interstitial });
    //   await AdMob.prepareRewardVideoAd({ adId: AD_UNITS[platform].rewarded });
    console.log('[ads] stub initialised', JSON.stringify(persisted.counters));
  },

  get isBusy() { return overlayBusy; },
  get counters() { return { ...persisted.counters }; },
  get state() { return { ...persisted }; },
  logOpportunity,

  /**
   * Rewarded video. Resolves true if the player earned the reward.
   * placement is one of PLACEMENTS (revive | swap | double_coins | save_streak).
   */
  async showRewarded(placement) {
    if (overlayBusy) return false;
    logOpportunity('rewarded_' + placement, { outcome: 'shown' });
    // TODO(AdMob):
    //   await AdMob.prepareRewardVideoAd({ adId: AD_UNITS[platform].rewarded });
    //   const reward = await AdMob.showRewardVideoAd();   // listen for RewardAdPluginEvents.Rewarded
    //   return !!reward;
    // TODO(H5): return new Promise(res => adBreak({ type: 'reward', name: placement,
    //   beforeReward: (show) => show(), adViewed: () => res(true), adDismissed: () => res(false),
    //   adBreakDone: (i) => i.breakStatus !== 'viewed' && res(false) }));
    await playFakeAd('REWARDED AD', PLACEMENTS[placement] || 'Reward');
    logOpportunity('rewarded_' + placement, { outcome: 'rewarded' });
    return true;
  },

  /** Count a finished game (call once per game over). */
  registerGameOver() {
    persisted.gameOversSinceInterstitial++;
    persist();
  },

  /**
   * Call when the player leaves the results screen (Play again / Menu).
   * Shows an interstitial after every 3rd game over, never in a new player's first 2 games,
   * and never closer than 90 s to the previous one. lifetimeGames = completed games so far.
   */
  async maybeInterstitial(lifetimeGames) {
    if (persisted.gameOversSinceInterstitial < CONFIG.interstitialEveryGameOvers) return false;
    if (lifetimeGames <= CONFIG.noInterstitialUntilGames) {
      logOpportunity('interstitial', { outcome: 'blocked_new_player' });
      return false;
    }
    const since = clock.now() - persisted.lastInterstitialAt;
    if (since < CONFIG.interstitialMinGapMs) {
      logOpportunity('interstitial', { outcome: 'blocked_cooldown', sinceMs: since });
      return false;
    }
    logOpportunity('interstitial', { outcome: 'shown' });
    // TODO(AdMob):
    //   await AdMob.prepareInterstitial({ adId: AD_UNITS[platform].interstitial });
    //   await AdMob.showInterstitial();
    // TODO(H5): await new Promise(res => adBreak({ type: 'next', name: 'game-over', adBreakDone: res }));
    await playFakeAd('FULL-SCREEN AD', 'Interstitial after game over');
    persisted.gameOversSinceInterstitial = 0;
    persisted.lastInterstitialAt = clock.now();
    persist();
    return true;
  },

  /** Banners only exist on the menu and results screens - never over the board. */
  setBanner(visible) {
    // TODO(AdMob): visible
    //   ? AdMob.showBanner({ adId: AD_UNITS[platform].banner, adSize: BannerAdSize.ADAPTIVE_BANNER, position: BannerAdPosition.BOTTOM_CENTER })
    //   : AdMob.hideBanner();
    // TODO(H5/AdSense): put an <ins class="adsbygoogle"> into .banner-slot and push() it.
    document.querySelectorAll('.banner-slot').forEach((el) => { el.hidden = !visible; });
    if (visible) logOpportunity('banner', { outcome: 'impression_slot' });
  },
};
