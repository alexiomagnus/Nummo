import { useCallback, useEffect, useRef, useState } from 'react';
import { pageMicrophone } from '../../services/androidApp';

export type MicrophoneState = 'off' | 'asking' | 'on' | 'refused' | 'missing' | 'outdated';

// The microphone read by the frequency visualiser. The sound only goes through an AnalyserNode: never played, recorded or sent.
// It opens from a press and closes with `stop`, with the page out of sight and on leaving.
export function useMicrophone() {
  const [state, setState] = useState<MicrophoneState>('off');
  const analyser = useRef<AnalyserNode | null>(null);
  const close = useRef<(() => void) | null>(null);
  const stop = useCallback(() => { close.current?.(); setState('off'); }, []);
  useEffect(() => {
    // Not while Android or the browser asks: the question itself may cover the page.
    const hidden = () => { if (document.hidden && analyser.current) stop(); };
    document.addEventListener('visibilitychange', hidden);
    return () => { document.removeEventListener('visibilitychange', hidden); close.current?.(); };
  }, [stop]);

  const start = async () => {
    if (close.current) return;
    if (!pageMicrophone()) { setState('outdated'); return; }
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioContext === 'undefined') { setState('missing'); return; }
    let active = true;
    let media: MediaStream | undefined;
    let context: AudioContext | undefined;
    const end = () => {
      if (!active) return;
      active = false;
      analyser.current = null;
      close.current = null;
      media?.getTracks().forEach((track) => track.stop());
      void context?.close().catch(() => undefined);
    };
    close.current = end;
    setState('asking');
    try {
      // Created in the press, before any wait: Safari would leave it suspended.
      context = new AudioContext();
      // The filters made for calls would hide most of what there is to see.
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      if (!active) { stream.getTracks().forEach((track) => track.stop()); return; }
      media = stream;
      await context.resume();
      if (!active) return;
      if (document.hidden) { end(); setState('off'); return; }
      const node = context.createAnalyser();
      node.fftSize = 8192;
      node.smoothingTimeConstant = 0.7;
      node.minDecibels = -95;
      node.maxDecibels = -20;
      context.createMediaStreamSource(stream).connect(node);
      // Unplugged, or the permission taken back meanwhile.
      stream.getAudioTracks()[0]?.addEventListener('ended', () => { if (active) { end(); setState('off'); } });
      analyser.current = node;
      setState('on');
    } catch (error) {
      if (!active) return;
      end();
      setState(error instanceof DOMException && error.name === 'NotAllowedError' ? 'refused' : 'missing');
    }
  };
  return { state, analyser, start, stop };
}
