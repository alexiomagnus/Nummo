import type { PushStatus, PushSupport } from '../../services/pushNotifications';

// Why system notifications cannot be turned on here, in the words of the interface (Italian keys, translated by the caller); null when
// they can. Shared by the Notifications page, Settings and the welcome tour.
export function pushBlocked(support: PushSupport, status: PushStatus | null, android: boolean): string | null {
  if (support === 'unsupported') return 'Questo browser non supporta le notifiche di sistema.';
  if (support === 'needs-install') return 'Su iPhone e iPad le notifiche arrivano solo se aggiungi Nummo alla schermata Home: tocca Condividi, poi Aggiungi alla schermata Home, e apri Nummo da lì.';
  if (support === 'unconfigured') return 'Le notifiche di sistema non sono configurate in questa installazione di Nummo.';
  if (status !== 'denied') return null;
  return android ? 'Le notifiche di Nummo sono bloccate nelle impostazioni di Android. Consentile lì, poi torna qui.'
    : 'Le notifiche sono bloccate per questo sito. Per attivarle consenti le notifiche nelle impostazioni del browser, poi torna qui.';
}

// The last attempt to turn them on failed.
export function pushFailed(failure: 'browser' | 'service' | null): string | null {
  return failure === 'browser' ? 'Il browser non è riuscito a iscriversi al proprio servizio di notifiche. Riprova più tardi o con un altro browser.'
    : failure === 'service' ? 'Il servizio delle notifiche non risponde. Riprova più tardi.' : null;
}
