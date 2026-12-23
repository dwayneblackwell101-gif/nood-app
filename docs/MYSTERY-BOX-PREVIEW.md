# NOOD Mystery Box — animation preview

Open Account → Rewards → Mystery Box in a development build. It is also available
in a QA production build if EXPO_PUBLIC_MYSTERY_BOX_PREVIEW=true is set at build time.
Normal production builds do not show the entry; a direct route redirects to Rewards.

The original NOOD vault uses four taps, 3 charge/upgrade opportunities, a final
opening, native animation, haptics, tier colors, particles and two original
synthesized impact/reveal sound effects. Existing Expo dependencies are reused.
Sound can be muted; reduce-motion preferences skip movement. The preview is free
and replayable. It does not call any reward, coupon or wallet APIs.

## Verify in Expo
1. Open the Rewards screen while signed in (development build/Expo Go where the
   existing app supports Expo Go).
2. Tap the vault, or the charge button, once per charge. Attempt a double tap
   during the impact animation; it must not skip a charge.
3. Check the tier, glow, progress, opening, reveal, sound toggle, haptics and
   replay. Turn on Reduce Motion and check the immediate accessible result.
4. Try a small screen, Android, iOS and web as applicable. Navigate back while
   an animation/audio is active; confirm the UI remains responsive.
5. Verify existing Rewards, Lucky Spin and Scratch Prize still work.
6. In a release build without the QA flag, confirm the entry is hidden.

Logic tests (Node 24): node --test tests/mystery-box-preview.test.mjs

## Before enabling live prizes
The preview's 32% per-charge upgrade probability is a demonstration value,
not approved production odds. Tier names and offer labels are not redeemable.
Decide prize values, coupon/credit type, eligibility, terms, cooldown, and a
daily/global budget. Implement authenticated server-side issuance with an atomic
per-customer eligibility check, persisted reward outcome and idempotent claim
rather than trusting the preview's random or local state. Connect actual
redemption to the current checkout and show exact terms/expiry. Test all paths
and approve that backend before exposing a real reward.
