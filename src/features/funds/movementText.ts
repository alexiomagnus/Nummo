import type { MovementKind } from '../../domain/funds';
import type { useI18n } from '../../i18n/I18nProvider';

// The confirmation of deleting an income or a transfer, from its editor and from "Tutte le operazioni".
export const movementRemoval = (kind: MovementKind, t: ReturnType<typeof useI18n>['t']): { title: string; description: string } => kind === 'income'
  ? { title: t("Eliminare questa entrata?"), description: t("Il saldo del fondo cala dell’importo. Le spese non cambiano. L’operazione non può essere annullata.") }
  : { title: t("Eliminare questo trasferimento?"), description: t("I saldi dei due fondi tornano come prima del trasferimento. Le spese non cambiano. L’operazione non può essere annullata.") };
