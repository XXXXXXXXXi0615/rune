import { LoginSpeakerMutedIcon, LoginSpeakerWavesIcon } from './LoginLineIcons';
import { useEffect, useRef, useState } from 'react';
import { useMusicStore } from '@/store/musicStore';
import { useVoiceStore } from '@/store/voiceStore';

/** Local Login media lifecycle; never changes another player's state. */
export function LoginAmbientControl() {
  const audio = useRef<HTMLAudioElement | null>(null);
  const generation = useRef(0);
  const mounted = useRef(false);
  const [state, setState] = useState<'idle' | 'loading' | 'playing'>('idle');
  const [notice, setNotice] = useState('');
  const occupied = () => useMusicStore.getState().isPlaying || useVoiceStore.getState().isPlaying;
  useEffect(() => {
    mounted.current = true;
    const stop = () => { generation.current++; audio.current?.pause(); if (mounted.current) setState('idle'); };
    const yieldAudio = () => { if (occupied()) { stop(); setNotice('其他音訊正在播放，登入音樂已暫停。'); } };
    const unMusic = useMusicStore.subscribe(yieldAudio);
    const unVoice = useVoiceStore.subscribe(yieldAudio);
    const hide = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', stop);
    return () => {
      mounted.current = false; stop(); unMusic(); unVoice();
      document.removeEventListener('visibilitychange', hide); window.removeEventListener('pagehide', stop);
      if (audio.current) { audio.current.onpause = null; audio.current.onerror = null; audio.current.removeAttribute('src'); audio.current.load(); audio.current = null; }
    };
  }, []);
  const toggle = async () => {
    const id = ++generation.current;
    if (state !== 'idle') { audio.current?.pause(); setState('idle'); return; }
    if (occupied() || document.hidden) { setNotice('其他音訊正在播放或頁面不可見，登入音樂未啟動。'); return; }
    if (!audio.current) {
      const media = new Audio(); media.preload = 'none'; media.loop = true;
      media.src = `${import.meta.env.BASE_URL}audio/login/rune-login-ambient.mp3`;
      media.onpause = () => { if (mounted.current) setState('idle'); };
      media.onerror = () => { generation.current++; if (mounted.current) { setState('idle'); setNotice('音樂載入失敗，請重試。'); } };
      audio.current = media;
    }
    const media = audio.current;
    setNotice(''); setState('loading');
    try {
      await media.play();
      if (!mounted.current || id !== generation.current || occupied() || document.hidden) { media.pause(); return; }
      setState('playing');
    } catch (error) {
      if (!mounted.current || id !== generation.current) return;
      setState('idle'); setNotice(error instanceof DOMException && error.name === 'NotAllowedError' ? '瀏覽器未允許播放，請再次點擊。' : '音樂未能播放，請重試。');
    }
  };
  return <div className="rlg-audio-control" data-login-audio-state={state}>
    <button type="button" onClick={() => void toggle()} aria-label={state === 'idle' ? '播放登入背景音樂' : state === 'loading' ? '取消載入登入背景音樂' : '暫停登入背景音樂'} aria-pressed={state === 'playing'}>
      {state === 'playing' ? <LoginSpeakerWavesIcon /> : <LoginSpeakerMutedIcon />}
    </button><span role="status">{state === 'loading' ? '載入音樂中…' : notice}</span>
  </div>;
}
