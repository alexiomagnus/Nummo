import { flushSync } from 'react-dom';
import { eggOpeningAttribute, themeFading } from '../../theme/themeTransition';

// From the opened Nummo card to the choice (27 December, on request: the three icons vanished with the page and the choice faded in from
// nothing). In one view transition the old page fades out over the new one while each icon travels to its strip (`eggChip`; the rest is in
// GlobalStyle). Where it cannot run (`travelling` false) the choice enters like the other documents of Info.
export const eggChip = (egg: 'minesweeper' | 'snake' | 'spectrum') => ({ dataSet: { eggChip: egg } }) as object;

type Transition = { ready: Promise<void>; finished: Promise<void> };
export function openEggs(apply: (travelling: boolean) => void, reduced: boolean): void {
  const doc = document as Document & { startViewTransition?: (update: () => void) => Transition };
  if (!doc.startViewTransition || reduced || themeFading(doc)) { apply(false); return; }
  const root = doc.documentElement;
  root.setAttribute(eggOpeningAttribute, '');
  const transition = doc.startViewTransition(() => flushSync(() => apply(true)));
  // Skipped by the browser (a hidden page): the choice is there all the same.
  transition.ready.catch(() => undefined);
  transition.finished.catch(() => undefined).finally(() => root.removeAttribute(eggOpeningAttribute));
}
