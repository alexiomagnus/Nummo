import type { AndroidBridge } from '../services/androidApp.ts';
import { androidBridge } from '../services/androidApp.ts';

// Haptic feedback only inside Nummo's Android app (23 November 2026, user's request): there the bridge
// (`services/androidApp.ts`) reaches Android's native touch feedback (`performHapticFeedback`), which follows Android's
// touch-feedback setting and keeps working on silent and in Do Not Disturb. In the browser nothing vibrates and the
// "Vibrazione" switch is not shown: the Vibration API gave only plain one-shot pulses, silenced by Chrome on silent and in
// Do Not Disturb (VibrationManagerAndroid.java), with no way for the page to tell. History of the browser pulses (5/4 ms
// on 22 November) in HANDOFF.md; `docs/testing/prova-vibrazione.html` remains as a record of those trials.
//
// One effect everywhere, with the same strength (23 November, user's request): `tap`. The app decides what it is: from
// 0.3.2 Android's LONG_PRESS / HEAVY_CLICK, one step stronger (same day, on request); up to 0.3.1 VIRTUAL_KEY / CLICK.
// `tick`, only for the dragged fast scrollbar, has to feel different (24 December, on request): from the app 1.0.11 the system's
// softest effect, made for frequent steps (SEGMENT_FREQUENT_TICK on Android 14+, TEXT_HANDLE_MOVE before).
// The app 1.0.10 used SEGMENT_TICK / CLOCK_TICK. From 1.0.12, where the phone can (Android 13+), a low tick at a fraction of its
// strength, softer than any of the system's ready-made effects, and less often.
export type HapticEffect = 'tap' | 'tick';
export const hapticEffect: HapticEffect = 'tap';

// Minimum time between two accepted vibrations. Pulses closer than this are felt as one longer buzz (fast drag across
// the pill, finger hovering on a slot border, release right after the last crossing): the later request is dropped,
// never queued.
export const hapticGap = 60;
// The soft ticks may follow each other a little more closely.
export const tickGap = 45;

type HapticBridge = Pick<AndroidBridge, 'haptic'>;

// Whether this device gets haptics at all (and the "Vibrazione" switch is shown): only in the Android app.
export function hasHaptics(bridge: HapticBridge | undefined = androidBridge()): boolean {
  return bridge !== undefined;
}

export type Haptics = (enabled: boolean, effect?: HapticEffect) => boolean;

// One gate per app (the provider creates it). Returns whether the vibration was requested; a bridge that throws is never
// an error for the app, and a failed request does not hold back the next one.
export function createHaptics(
  bridge: HapticBridge | undefined = androidBridge(),
  now: () => number = () => (typeof performance === 'undefined' ? Date.now() : performance.now()),
): Haptics {
  let last = Number.NEGATIVE_INFINITY;
  return (enabled, effect = hapticEffect) => {
    if (!enabled || !bridge) return false;
    const time = now();
    if (time - last < (effect === 'tick' ? tickGap : hapticGap)) return false;
    try { bridge.haptic(effect); } catch { return false; }
    last = time;
    return true;
  };
}
