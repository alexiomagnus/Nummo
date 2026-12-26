import { useEffect, useRef, useState } from 'react';
import { Text } from 'react-native-paper';
import { Button } from '../../components/Button';
import { SvgIcon } from '../../components/SvgIcon';
import { useI18n } from '../../i18n/I18nProvider';
import { deviceDictation } from '../../services/androidApp';

type Recognition = {
  lang: string;
  start(): void;
  abort(): void;
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
};
type Constructor = new () => Recognition;
const mic = 'M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.93V22h2v-4.07A7 7 0 0 0 19 11z';

type Props = {
  busy: boolean;
  listening: boolean;
  setListening: (active: boolean) => void;
  append: (text: string) => void;
  error: (value: string) => void;
};

export function Dictation({ busy, listening, setListening, append, error }: Props) {
  const { t, locale } = useI18n();
  const native = deviceDictation();
  const page = globalThis as { SpeechRecognition?: Constructor; webkitSpeechRecognition?: Constructor };
  const Speech = page.SpeechRecognition ?? page.webkitSpeechRecognition;
  const cancel = useRef<(() => void) | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => () => cancel.current?.(), []);
  if (unavailable || (!native && !Speech)) return <Text variant="bodySmall">{t("Dettatura non disponibile. Puoi usare il microfono della tastiera.")}</Text>;

  const start = () => {
    if (busy || cancel.current) return;
    error('');
    setListening(true);
    let active = true;
    let stop: (() => void) | undefined;
    let cleanup = () => {};
    const finish = (text = '', message: string | null = '') => {
      if (!active) return;
      active = false;
      cancel.current = null;
      cleanup();
      setListening(false);
      if (message === null) return;
      if (message) error(message);
      else if (text.trim()) append(text.trim());
      else error('Nessuna voce riconosciuta. Riprova.');
    };
    cancel.current = () => {
      active = false;
      cancel.current = null;
      stop?.();
    };
    if (native) {
      stop = native(locale, (status, text) => {
        if (status === 'unavailable') setUnavailable(true);
        finish(status === 'ok' ? text : '', status === 'cancelled' || status === 'unavailable' ? null : '');
      });
      return;
    }
    try {
      const session = new Speech!();
      session.lang = locale;
      session.onresult = event => finish(event.results[0]?.[0]?.transcript);
      session.onend = () => finish();
      session.onerror = event => finish('', ['not-allowed', 'service-not-allowed', 'audio-capture'].includes(event.error)
        ? 'Microfono non disponibile. Controlla i permessi del browser.'
        : 'Dettatura interrotta. Controlla la connessione o usa la tastiera.');
      const hide = () => { if (document.hidden && active) { finish('', null); session.abort(); } };
      document.addEventListener('visibilitychange', hide);
      cleanup = () => document.removeEventListener('visibilitychange', hide);
      stop = () => { cleanup(); session.abort(); };
      session.start();
    } catch {
      cancel.current?.();
      setListening(false);
      setUnavailable(true);
    }
  };

  return <>
    <Button mode="outlined" disabled={busy} icon={({size,color}) => <SvgIcon shape={mic} size={size} color={color} />}
      onPress={listening ? () => { cancel.current?.(); setListening(false); } : start}>
      {listening ? t("In ascolto… Annulla") : t("Detta")}
    </Button>
    <Text variant="bodySmall">{t("Il dispositivo o il browser può elaborare la voce online. Controlla il testo prima di inviarlo.")}</Text>
  </>;
}
