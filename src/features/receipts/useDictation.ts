import { useEffect, useRef, useState, type RefObject } from 'react';
import { useI18n } from '../../i18n/I18nProvider';
import { deviceDictation, deviceListening } from '../../services/androidApp';

type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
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

export type Dictation = {
  start: () => void;
  // Ends now and keeps the words. Null while Google's window of older apps listens: it has its own end.
  stop: (() => void) | null;
  cancel: () => void;
  // The words so far, not in the text yet.
  heard: string;
  // `stop` was pressed, the last words are on their way.
  ending: boolean;
  // The volume of the voice, 0-1, read at each frame by the wave; null where it is not known (browsers).
  level: RefObject<number | null>;
};

// Dictation of "Compila con AI": null where neither the app nor the browser offers it (the keyboard's microphone remains). It goes
// on through the pauses until `stop` (27 December, on request). Apps before NummoSpeech/2 open Google's window over the page.
export function useDictation({ busy, listening, setListening, append, error }: Props): Dictation | null {
  const { locale } = useI18n();
  const listen = deviceListening();
  const windowed = listen ? undefined : deviceDictation();
  const page = globalThis as { SpeechRecognition?: Constructor; webkitSpeechRecognition?: Constructor };
  const Speech = page.SpeechRecognition ?? page.webkitSpeechRecognition;
  const cancel = useRef<(() => void) | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const level = useRef<number | null>(null);
  const [heard, setHeard] = useState('');
  const [ending, setEnding] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  // The end may come several renders after the start: the text is added to the current one.
  const latest = useRef(append);
  latest.current = append;
  useEffect(() => () => cancel.current?.(), []);
  if (unavailable || (!listen && !windowed && !Speech)) return null;

  const start = () => {
    if (busy || cancel.current) return;
    error('');
    setHeard('');
    setEnding(false);
    level.current = null;
    setListening(true);
    let active = true;
    let drop = () => {};
    const close = () => {
      active = false;
      cancel.current = null;
      stop.current = null;
      setHeard('');
      setEnding(false);
    };
    const finish = (text = '', message: string | null = '') => {
      if (!active) return;
      close();
      setListening(false);
      if (message === null) return;
      if (message) error(message);
      else if (text.trim()) latest.current(text.trim());
      else error('Nessuna voce riconosciuta. Riprova.');
    };
    cancel.current = () => { close(); drop(); };
    if (listen) {
      const session = listen(locale, {
        text: setHeard,
        level: (value) => { level.current = value; },
        done: (status, value) => {
          if (status === 'unavailable') setUnavailable(true);
          if (status === 'ok') finish(value);
          else finish('', status !== 'error' ? null : value === 'permission' ? 'Microfono non disponibile. Consenti il microfono a Nummo nelle impostazioni di Android.' : interrupted);
        },
      });
      drop = session.cancel;
      if (active) stop.current = session.stop;
      return;
    }
    if (windowed) {
      drop = windowed(locale, (status, text) => {
        if (status === 'unavailable') setUnavailable(true);
        finish(status === 'ok' ? text : '', status === 'cancelled' || status === 'unavailable' ? null : '');
      });
      return;
    }
    try {
      const session = new Speech!();
      // `said`: the sentences of the sessions already closed; a browser closes one at a pause, or after about a minute.
      let said = '', words = '', open = true, ended = false, startedAt = Date.now(), failures = 0;
      const all = () => [said, words].map((part) => part.trim()).filter(Boolean).join(' ');
      session.lang = locale;
      session.interimResults = true;
      // Chrome on Android repeats the words of a continuous session: there it is started again at each pause.
      session.continuous = !/Android/.test(navigator.userAgent);
      session.onresult = event => {
        if (!active) return;
        words = Array.from(event.results, (result) => result[0]?.transcript ?? '').join('');
        setHeard(all());
      };
      let timer: ReturnType<typeof setTimeout> | undefined;
      const leave = () => { clearTimeout(timer); document.removeEventListener('visibilitychange', hide); };
      // The page is hidden: the microphone closes, what was heard stays.
      const hide = () => { if (document.hidden && active) { leave(); finish(all(), all() ? '' : null); session.abort(); } };
      const again = () => {
        if (!active) return;
        open = true;
        startedAt = Date.now();
        try { session.start(); } catch { leave(); finish(all(), all() ? '' : interrupted); }
      };
      session.onend = () => {
        if (!active) return;
        open = false;
        said = all();
        words = '';
        failures = Date.now() - startedAt < 300 ? failures + 1 : 0;
        if (ended || failures > 3) { leave(); finish(said, said || ended ? '' : interrupted); } else timer = setTimeout(again, 80);
      };
      // Silence is only a pause: `onend` follows and listens again.
      session.onerror = event => {
        if (event.error === 'no-speech') return;
        leave();
        if (all()) finish(all());
        else if (braveDesktop() && ['network', 'language-not-supported'].includes(event.error)) finish('', noBraveModel);
        else finish('', ['not-allowed', 'service-not-allowed', 'audio-capture'].includes(event.error) ? 'Microfono non disponibile. Controlla i permessi del browser.' : interrupted);
      };
      document.addEventListener('visibilitychange', hide);
      drop = () => { leave(); session.abort(); };
      session.start();
      stop.current = () => { ended = true; if (open) session.stop(); else { leave(); finish(all()); } };
    } catch {
      cancel.current?.();
      setListening(false);
      setUnavailable(true);
    }
  };

  return {
    start, heard, ending, level,
    stop: listening && !windowed ? () => { if (!stop.current || ending) return; setEnding(true); stop.current(); } : null,
    cancel: () => { cancel.current?.(); setListening(false); },
  };
}

// Brave offers the API without Google's service: on desktop it answers only with a speech model of its own, downloaded by the user
// (English since 1.100, the other languages planned for 1.102: github.com/brave/brave-browser/issues/3725). Without it: `network`.
const braveDesktop = () => 'brave' in navigator && !/Android|iPhone|iPad/.test(navigator.userAgent);
const noBraveModel = 'Brave non ha un modello vocale per questa lingua. Se disponibile, scaricalo da brave://settings/privacy, oppure usa un altro browser.';
const interrupted = 'Dettatura interrotta. Controlla la connessione o usa la tastiera.';
