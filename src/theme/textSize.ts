// The system's font size can change while the page is open (the Android app passes it on, MainActivity.onConfigurationChanged): the
// WebView then enlarges the text without a resize or any other event. One hidden sample of text, shared by whoever measures text by
// itself, tells when that happens. Boxes measured with onLayout follow on their own.
const listeners = new Set<() => void>();
let stop: (() => void) | null = null;

function watch(): () => void {
  const sample = document.createElement('span');
  // Pinned to the corner, so it never makes the document scroll.
  Object.assign(sample.style, { position: 'absolute', top: '0', left: '0', pointerEvents: 'none', visibility: 'hidden', whiteSpace: 'nowrap',
    fontFamily: 'monospace', fontSize: '40px' });
  sample.setAttribute('aria-hidden', 'true');
  sample.textContent = '0000';
  document.body.appendChild(sample);
  let width = sample.getBoundingClientRect().width;
  const observer = new ResizeObserver(() => {
    const next = sample.getBoundingClientRect().width;
    if (next === width) return;
    width = next;
    listeners.forEach((listener) => listener());
  });
  observer.observe(sample);
  return () => { observer.disconnect(); sample.remove(); };
}

export function observeTextSize(listener: () => void): () => void {
  if (typeof ResizeObserver === 'undefined') return () => {};
  listeners.add(listener);
  stop ??= watch();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) { stop?.(); stop = null; }
  };
}
