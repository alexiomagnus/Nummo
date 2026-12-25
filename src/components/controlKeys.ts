// Keys React Native Web leaves out: its Pressable answers Enter everywhere but Space only on buttons, and knows nothing of radio
// groups. One listener for the whole page, so every switch, checkbox, menu item and radio behaves the same (audit of 25 December).
const spaceRoles = new Set(['switch', 'checkbox', 'radio', 'menuitem']);
const nativeControls = new Set(['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'A']);

// The radio an arrow moves to, around the ends; null for any other key.
export function nextRadio(key: string, index: number, count: number): number | null {
  if (count < 2 || index < 0) return null;
  if (key === 'ArrowRight' || key === 'ArrowDown') return (index + 1) % count;
  if (key === 'ArrowLeft' || key === 'ArrowUp') return (index - 1 + count) % count;
  return null;
}

// One Tab stop per group: the chosen radio, or the first while nothing is chosen.
export const radioTabIndex = (selected: boolean, chosen: boolean, index: number): 0 | -1 => (selected || (!chosen && index === 0) ? 0 : -1);

export function handleControlKey(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  const role = target.getAttribute('role') ?? '';
  if (!spaceRoles.has(role) || target.getAttribute('aria-disabled') === 'true') return;
  if (event.key === ' ') {
    if (nativeControls.has(target.tagName)) return; // The browser does it.
    event.preventDefault(); // Never scrolls the page, also while the key is held.
    if (!event.repeat) target.click();
    return;
  }
  if (role !== 'radio') return;
  const radios = [...target.closest('[role="radiogroup"]')?.querySelectorAll<HTMLElement>('[role="radio"]:not([aria-disabled="true"])') ?? []];
  const next = nextRadio(event.key, radios.indexOf(target), radios.length);
  if (next === null) return;
  event.preventDefault();
  radios[next]!.focus();
  radios[next]!.click();
}
