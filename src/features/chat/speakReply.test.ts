// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

describe('speakReply', () => {
  afterEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
  });

  it('is hidden when speechSynthesis is missing', async () => {
    vi.stubGlobal('speechSynthesis', undefined);
    vi.stubGlobal('SpeechSynthesisUtterance', undefined);
    const { canSpeakReply } = await import('./speakReply');
    expect(canSpeakReply()).toBe(false);
  });

  it('speaks one reply at a time and stops when toggled again', async () => {
    const spoken: string[] = [];
    const utterance = {
      onend: null as null | (() => void),
      onerror: null as null | (() => void),
      lang: '',
      voice: undefined as SpeechSynthesisVoice | undefined,
    };
    const synth = {
      getVoices: () => [{ lang: 'zh-TW', name: 'Mei' } as SpeechSynthesisVoice],
      speak: (item: typeof utterance) => { spoken.push(item.lang); },
      cancel: vi.fn(),
    };
    vi.stubGlobal('SpeechSynthesisUtterance', function MockUtterance(this: typeof utterance, _text: string) {
      Object.assign(this, utterance);
      return this;
    });
    vi.stubGlobal('speechSynthesis', synth);
    const { canSpeakReply, getSpeakingReplyId, toggleSpeakReply, stopSpeaking } = await import('./speakReply');
    expect(canSpeakReply()).toBe(true);
    toggleSpeakReply('m1', '你好');
    expect(getSpeakingReplyId()).toBe('m1');
    expect(spoken).toEqual(['zh-TW']);
    toggleSpeakReply('m1', '你好');
    expect(synth.cancel).toHaveBeenCalled();
    expect(getSpeakingReplyId()).toBeNull();
    stopSpeaking();
  });
});
