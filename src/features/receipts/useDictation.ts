import { useEffect, useRef, useState } from 'react';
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

type Props = {
  busy: boolean;
  listening: boolean;
  setListening: (active: boolean) => void;
  append: (text: string) => void;
  error: (value: string) => void;
};

// Dictation of the AI chat: null where neither the app nor the browser offers it (the keyboard's microphone remains).
export function useDictation({ busy, listening, setListening, append, error }: Props): { toggle: () => void } | null {
  const { locale } = useI18n();
  const native = deviceDictation();
  const page = globalThis as { SpeechRecognition?: Constructor; webkitSpeechRecognition?: Constructor };
  const Speech = page.SpeechRecognition ?? page.webkitSpeechRecognition;
  const cancel = useRef<(() => void) | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => () => cancel.current?.(), []);
  if (unavailable || (!native && !Speech)) return null;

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

  return { toggle: listening ? () => { cancel.current?.(); setListening(false); } : start };
}
