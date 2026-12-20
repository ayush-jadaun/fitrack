import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { speechRecognition } from './native';
import { joinTranscript } from './protocol';

export type TalkState = 'unavailable' | 'idle' | 'starting' | 'listening' | 'denied' | 'error';

const lang = () => { try { return Intl.DateTimeFormat().resolvedOptions().locale || 'en-IN'; } catch { return 'en-IN'; } };
// Continuous listening (keep going while held) needs Android 13+; older Android stops at the first pause.
const continuous = Platform.OS === 'ios' || (typeof Platform.Version === 'number' && Platform.Version >= 33);

/**
 * Hold to talk: press = listen, release = stop and hand the transcript to onFinal (as the PWA sends speech as a
 * text command). On-device speech recognition via expo-speech-recognition; 'unavailable' in builds without it.
 */
export function useHoldToTalk(onFinal: (text: string) => void, beforeStart?: () => void) {
  const mod = speechRecognition();
  const [state, setState] = useState<TalkState>(mod ? 'idle' : 'unavailable');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const held = useRef(false);
  const active = useRef(false); // a session is starting or running (a ref: release can come before a re-render)
  const finals = useRef<string[]>([]);
  const interim = useRef('');
  const final = useRef(onFinal);
  useEffect(() => { final.current = onFinal; });

  useEffect(() => {
    if (!mod) return;
    const M = mod.ExpoSpeechRecognitionModule;
    const subs = [
      M.addListener('start', () => setState('listening')),
      M.addListener('result', (e) => {
        const t = e.results[0]?.transcript ?? '';
        if (e.isFinal) { finals.current.push(t); interim.current = ''; } else interim.current = t;
        setText(joinTranscript(finals.current, interim.current));
      }),
      M.addListener('error', (e) => {
        if (e.error === 'aborted' || e.error === 'no-speech' || e.error === 'speech-timeout') return; // nothing heard: not an error
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { setState('denied'); return; }
        setError(e.message || e.error);
        setState('error');
      }),
      M.addListener('end', () => {
        active.current = false;
        const said = joinTranscript(finals.current, interim.current);
        finals.current = []; interim.current = '';
        setText('');
        setState((s) => (s === 'denied' || s === 'error' ? s : 'idle'));
        if (said) final.current(said);
      }),
    ];
    return () => { subs.forEach((s) => s.remove()); M.abort(); };
  }, [mod]);

  async function start() {
    if (!mod || active.current) return;
    held.current = true;
    active.current = true;
    setError(null);
    setState('starting');
    const M = mod.ExpoSpeechRecognitionModule;
    const perm = await M.requestPermissionsAsync().catch(() => null);
    if (!perm?.granted) { active.current = false; setState('denied'); return; }
    if (!held.current) { active.current = false; setState('idle'); return; } // let go while the permission prompt was up
    beforeStart?.();
    finals.current = []; interim.current = '';
    M.start({ lang: lang(), interimResults: true, continuous, addsPunctuation: true });
  }

  function stop() {
    held.current = false;
    if (mod && active.current) mod.ExpoSpeechRecognitionModule.stop(); // its 'end' event sends the transcript
  }

  return { state, text, error, start, stop };
}
