import { ActionRow, ListGroup, RowDivider, ToggleRow } from '../../components/ActionList';
import { iconShapes } from '../../components/SvgIcon';
import { useI18n } from '../../i18n/I18nProvider';
import { androidNotifications } from '../../services/androidApp';
import { pushBlocked, pushFailed } from '../notifications/pushMessage';
import type { PushState } from '../notifications/usePushNotifications';

// Impostazioni: the choices of the welcome tour that need the open archive (the reminder times come from its data) and the tour itself.
// The tips are the same preference as "Mostra suggerimenti", in the "Nascondi" group.
export function TourSettings({ push, onOpenNotifications, onReplay }: { push: PushState; onOpenNotifications: () => void; onReplay: () => void }) {
  const { t } = useI18n();
  const { support, status, failure, busy } = push;
  const android = androidNotifications();
  const blocked = pushBlocked(support, status, android !== undefined);
  return (
    <ListGroup icon={iconShapes.bell} label={t("Notifiche e tour")}>
      <ToggleRow icon={iconShapes.bell} title={t("Notifiche di sistema")} subtitle={t(blocked ?? pushFailed(failure) ?? 'Promemoria e riepiloghi su questo dispositivo.')}
        value={status === 'active'} disabled={blocked !== null || status === null || busy} onChange={(on) => void (on ? push.enable() : push.disable())} />
      <RowDivider />
      {android && status === 'denied' && <ActionRow icon={iconShapes.settings} title={t("Apri le impostazioni")} onPress={() => android.openNotificationSettings()} />}
      <ActionRow icon={iconShapes.clock} title={t("Avvisi e orari")} subtitle={t("Scegli quali notifiche ricevere e a che ora.")} onPress={onOpenNotifications} />
      <RowDivider />
      <ActionRow icon={iconShapes.sparkles} title={t("Rivedi il tour")} subtitle={t("La presentazione delle funzioni principali.")} arrow={false} onPress={onReplay} />
    </ListGroup>
  );
}
