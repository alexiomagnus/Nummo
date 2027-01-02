// The bars of the frequency visualiser (Info's easter egg, 27 December, on request), from the bytes (0-255) of an AnalyserNode.
// The range of human hearing (27 December, on request).
export const lowestHz = 20;
export const highestHz = 20_000;

// The frequencies written under the bars (2 January, on request), evenly spaced: between one and the next, equal steps for equal
// musical intervals. `inset`: how far inside the axis (0-1) the middle of the first and last label is, as their text stays within it.
export const axisStops = [lowestHz, 100, 1000, 5000, 10_000, highestHz] as const;
const lastStop = axisStops.length - 1;
const stopPosition = (stop: number, inset: number) => stop === 0 ? 0 : stop === lastStop ? 1 : inset + stop * (1 - 2 * inset) / lastStop;

// Where a frequency falls along the axis (0-1), and the frequency at a point of it.
export function axisPosition(hz: number, inset = 0): number {
  let stop = 0;
  while (stop < lastStop - 1 && hz >= axisStops[stop + 1]!) stop++;
  const from = stopPosition(stop, inset), low = axisStops[stop]!;
  return from + (stopPosition(stop + 1, inset) - from) * Math.log(hz / low) / Math.log(axisStops[stop + 1]! / low);
}
export function axisHz(position: number, inset = 0): number {
  let stop = 0;
  while (stop < lastStop - 1 && position >= stopPosition(stop + 1, inset)) stop++;
  const from = stopPosition(stop, inset), low = axisStops[stop]!;
  return low * (axisStops[stop + 1]! / low) ** ((position - from) / (stopPosition(stop + 1, inset) - from));
}

// The level (0-1) of each of `count` bars. `binHz`: the width of one bin. A bar narrower than a bin reads between the two nearest.
export function barLevels(bins: ArrayLike<number>, binHz: number, count: number, inset = 0): number[] {
  const at = (index: number) => bins[Math.min(bins.length - 1, Math.max(0, index))] ?? 0;
  const edge = (bar: number) => axisHz(bar / count, inset) / binHz;
  return Array.from({ length: count }, (_, bar) => {
    const from = edge(bar), to = edge(bar + 1);
    const first = Math.ceil(from), last = Math.ceil(to) - 1;
    let level = 0;
    if (first > last) {
      const middle = (from + to) / 2, low = Math.floor(middle);
      level = at(low) + (at(low + 1) - at(low)) * (middle - low);
    } else for (let index = first; index <= last && index < bins.length; index++) level = Math.max(level, at(index));
    return level / 255;
  });
}

// How loud a stretch of sound is, in dB under the loudest the microphone can tell (0 dB): what a page can know. The dB of a sound
// level meter would need each microphone calibrated. null for no signal at all.
export function levelDb(samples: ArrayLike<number>): number | null {
  let sum = 0;
  for (let index = 0; index < samples.length; index++) sum += samples[index]! ** 2;
  return sum > 0 ? Math.max(-100, Math.min(0, 10 * Math.log10(sum / samples.length))) : null;
}

// The strongest frequency, refined between the bins around it; null when nothing stands out of the silence.
export function strongestHz(bins: ArrayLike<number>, binHz: number, threshold = 90): number | null {
  let best = -1;
  for (let index = Math.max(1, Math.ceil(lowestHz / binHz)); index < bins.length - 1 && index * binHz <= highestHz; index++) {
    if (bins[index]! >= threshold && (best < 0 || bins[index]! > bins[best]!)) best = index;
  }
  if (best < 0) return null;
  const before = bins[best - 1]!, peak = bins[best]!, after = bins[best + 1]!;
  const curve = before - 2 * peak + after;
  return (best + (curve === 0 ? 0 : (before - after) / (2 * curve))) * binHz;
}
