// The bars of the frequency visualiser (Info's easter egg, 27 December, on request), from the bytes (0-255) of an AnalyserNode.
// The range of human hearing (27 December, on request).
export const lowestHz = 20;
export const highestHz = 20_000;

// Where a frequency falls along the axis (0-1): equal steps for equal musical intervals.
export const axisPosition = (hz: number): number => Math.log(hz / lowestHz) / Math.log(highestHz / lowestHz);

// The level (0-1) of each of `count` bars. `binHz`: the width of one bin. A bar narrower than a bin reads between the two nearest.
export function barLevels(bins: ArrayLike<number>, binHz: number, count: number): number[] {
  const at = (index: number) => bins[Math.min(bins.length - 1, Math.max(0, index))] ?? 0;
  const edge = (bar: number) => lowestHz * (highestHz / lowestHz) ** (bar / count) / binHz;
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
