/** A local, non-redeemable animation preview. Never use this for issuing rewards. */
export const TAPS_TO_OPEN = 4;
export const UPGRADE_CHANCE = 0.32;

export const TIERS = [
  { name: 'Copper', color: '#FF8642', light: '#FFCF9E', dark: '#9A391C', prize: 'Starter offer' },
  { name: 'Silver', color: '#A7DCF4', light: '#F1FCFF', dark: '#2E6191', prize: 'Special offer' },
  { name: 'Prism', color: '#B99CFE', light: '#F0DFFF', dark: '#5931AC', prize: 'Premium offer' },
  { name: 'Crown', color: '#FFD365', light: '#FFF6C9', dark: '#A86A15', prize: 'Top-tier offer' },
] as const;

export type PreviewState = { taps: number; tierIndex: number; opened: boolean };

export function initialPreview(): PreviewState {
  return { taps: 0, tierIndex: 0, opened: false };
}

/** Three charge hits can raise the tier; the fourth opens the parcel. */
export function advancePreview(state: PreviewState, roll: number): PreviewState {
  if (state.opened || state.taps >= TAPS_TO_OPEN) return state;
  const taps = state.taps + 1;
  const opened = taps === TAPS_TO_OPEN;
  return {
    taps,
    tierIndex: !opened && Number.isFinite(roll) && roll >= 0 && roll < UPGRADE_CHANCE
      ? Math.min(state.tierIndex + 1, TIERS.length - 1)
      : state.tierIndex,
    opened,
  };
}

/** Dev builds show the preview. Production must explicitly opt in for QA builds. */
export function isMysteryBoxPreviewEnabled(): boolean {
  return (typeof __DEV__ !== 'undefined' && __DEV__) ||
    process.env.EXPO_PUBLIC_MYSTERY_BOX_PREVIEW === 'true';
}
