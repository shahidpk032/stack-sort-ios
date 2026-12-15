/**
 * ads.js - Version 1.0 is ad-free.
 *
 * There are no ads in this version: no banners, no full-screen ads, no rewarded videos.
 * The reward buttons (revive, swap, double coins, save streak) grant their reward directly.
 * The rest of the game talks only to the small API exported below (Ads), so a real ad SDK
 * can be added later by editing this file only.
 */

export const Ads = {
  init() {},
  get isBusy() { return false; },
  logOpportunity() {},

  /** Resolves true straight away: the reward is granted without an ad. */
  async showRewarded(_placement) { return true; },

  registerGameOver() {},

  /** No full-screen ads in this version. */
  async maybeInterstitial(_lifetimeGames) { return false; },

  /** No banners in this version. */
  setBanner(_visible) {},
};
