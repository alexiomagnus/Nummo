import type { TourTarget } from '../../components/tourMark.ts';

// The steps after the welcome slide. `targets`: what each one points at, the first one on screen (on phones the "Nuova spesa" action is
// not there while its own page is open: the amount takes its place). A step with none of them on screen is skipped (Liste, when its page is off).
export type TourStep = Readonly<{ id: string; targets: readonly TourTarget[]; title: string; text: string }>;
export const tourSteps: readonly TourStep[] = [
  { id: 'expense', targets: ['expense', 'amount'], title: 'Nuova spesa', text: 'Bastano importo, descrizione e categoria. Senza data vale oggi.' },
  { id: 'list', targets: ['list'], title: 'Uscite', text: 'Qui trovi le spese di ogni mese e gli abbonamenti, con ricerca e filtri.' },
  { id: 'dashboard', targets: ['dashboard'], title: 'Analisi', text: 'I grafici mostrano dove vanno i tuoi soldi per settimana, mese o anno.' },
  { id: 'funds', targets: ['funds'], title: 'Fondi', text: 'Dividi il denaro in fondi, ad esempio casa o vacanze, e segui saldo e budget di ognuno.' },
  { id: 'lists', targets: ['lists'], title: 'Liste', text: 'Prepara la spesa, spunta i prodotti e registra il totale come spesa.' },
  { id: 'menu', targets: ['menu'], title: 'Menu', text: 'Da qui apri Impostazioni, Notifiche, Categorie e Archiviazione e backup.' },
  // The same button again: the name and the picture are one page away, and the synced groups show them.
  { id: 'profile', targets: ['menu'], title: 'Il tuo profilo', text: 'In Menu → Impostazioni → Profilo scegli nome e avatar. Li vedrà anche chi è nei tuoi gruppi sincronizzati.' },
];

// The step to show going forward (1) or back (-1) from `from` (-1: the welcome slide), skipping those with nothing to point at.
// Forward past the last one: null, the tour ends. Back before the first one: -1.
export function nextStep(from: number, direction: 1 | -1, present: readonly boolean[]): number | null {
  for (let index = from + direction; index >= 0 && index < present.length; index += direction) if (present[index]) return index;
  return direction === 1 ? null : -1;
}
