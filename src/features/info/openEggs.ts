import { flushSync } from 'react-dom';
import { eggOpeningAttribute, themeFading } from '../../theme/themeTransition';

// From the opened Nummo card to the choice (27 December, on request: the three icons vanished with the page and the choice faded in from
// nothing). The rest of Info has already left while the card opened (EggInk), or the two pages would be read one over the other. In one view
// transition the strips fade in while each icon travels to its own (`eggChip`), and the words follow once the icons are past them
// (`eggWords`; the rest is in GlobalStyle). Where it cannot run (`travelling` false) the choice enters like the other documents of Info.
export const eggChip = (egg: 'minesweeper' | 'snake' | 'spectrum') => ({ dataSet: { eggChip: egg } }) as object;
export const eggWords = { dataSet: { eggWords: 'true' } } as object;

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
