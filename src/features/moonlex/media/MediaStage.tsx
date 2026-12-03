import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { VocabularyEntry } from '@/features/moonlex/types';
import { FrameAnnotator } from './FrameAnnotator';
import { formatMediaError, formatTimecode } from './localMedia';
import { activeCueAt, normalizeWordToken, splitCueTokens, type VttCue } from './parseVtt';
import type { LocalMediaSession } from './useLocalMediaSession';
import './mediaStage.css';

export interface MediaStageProps {
  session: LocalMediaSession;
  entries: readonly VocabularyEntry[];
  onStar: (wordId: string, starred: boolean) => boolean;
  readOnly: boolean;
}

interface Selection {
  readonly token: string;
  readonly cue: VttCue;
}

const RATES = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
const SKIP_SECONDS = 5;
const VIDEO_ACCEPT = 'video/mp4,video/webm,video/quicktime,video/*';

/**
 * Local-video learning stage. Blob URLs only, never uploaded, never persisted;
 * highlights and bookmarks stay in the page session and never become mastery.
 */
export function MediaStage({ session, entries, onStar, readOnly }: MediaStageProps) {
  const {
    videoRef, status, source, failure, duration, cues, subtitleName, highlights, bookmarks,
    attach, fail, confirmReady, release, loadSubtitles, addHighlight, removeHighlight,
    addBookmark, editBookmark, removeBookmark, rememberPosition, readResumePosition,
  } = session;
  const blockRef = useRef<HTMLElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [subtitlesOn, setSubtitlesOn] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [annotating, setAnnotating] = useState(false);
  const [notice, setNotice] = useState('');
  const [playError, setPlayError] = useState('');
  const [selection, setSelection] = useState<Selection | null>(null);

  const activeCue = useMemo(() => activeCueAt(cues, currentTime), [cues, currentTime]);
  const selectedEntry = useMemo(() => {
    if (!selection) return undefined;
    const token = normalizeWordToken(selection.token);
    if (!token) return undefined;
    return entries.find(entry => normalizeWordToken(entry.term) === token);
  }, [entries, selection]);

  const syncFromVideo = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    setCurrentTime(video.currentTime);
    rememberPosition(video.currentTime);
    setPlaying(!video.paused && !video.ended);
  }, [rememberPosition, videoRef]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || status !== 'ready') return;
    video.volume = volume;
    video.muted = muted;
    video.playbackRate = rate;
  }, [status, volume, muted, rate, videoRef]);

  // A detached media element can keep playing audio, so leaving the home view pauses it.
  useEffect(() => () => { videoRef.current?.pause(); }, [videoRef]);

  useEffect(() => {
    const onFullscreenChange = () => { if (!document.fullscreenElement) setExpanded(false); };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  /** The URL only ever changes from a user action here, so the view resets with it. */
  function resetView() {
    setPlaying(false);
    setCurrentTime(0);
    setSelection(null);
    setAnnotating(false);
    setExpanded(false);
    setPlayError('');
    setNotice('');
  }

  function pickVideo(file: File | null | undefined) {
    resetView();
    attach(file);
    if (file) setNotice(`已選擇本機影片「${file.name}」，正在確認可否解碼。檔案沒有上傳到任何伺服器。`);
  }

  function releaseMedia() {
    resetView();
    release();
  }

  async function pickSubtitles(file: File | null | undefined) {
    if (!file) return;
    const count = loadSubtitles(await file.text(), file.name);
    if (!count) {
      setSubtitlesOn(false);
      setNotice(`「${file.name}」讀不到可用的字幕時間軸，已維持無字幕狀態。`);
      return;
    }
    setSubtitlesOn(true);
    setNotice(`字幕「${file.name}」已載入，共 ${count} 句。`);
  }

  function onLoadedMetadata() {
    const video = videoRef.current;
    if (!video || !source) return;
    if (!video.videoWidth || !video.videoHeight) {
      fail({ reason: 'no-video-track', fileName: source.fileName });
      return;
    }
    if (Number.isFinite(video.duration) && video.duration > 0) {
      confirmReady(video.duration);
      // Coming back from the review flow remounts the element; the session keeps the position.
      const resume = readResumePosition();
      video.currentTime = resume > 0 && resume < video.duration ? resume : 0;
      syncFromVideo();
      return;
    }
    // A streamed WebM can report Infinity until its end is reached. Ask the element
    // for the real duration instead of guessing or declaring a playable file broken.
    video.currentTime = Number.MAX_SAFE_INTEGER;
  }

  function onDurationChange() {
    const video = videoRef.current;
    if (!video || status === 'ready') return;
    if (!Number.isFinite(video.duration) || video.duration <= 0) return;
    confirmReady(video.duration);
    video.currentTime = 0;
    syncFromVideo();
  }

  function onLoadedData() {
    // WebKit reports metadata at readyState 1 and drops a seek made that early,
    // so the remembered position is re-applied once a real picture exists.
    const video = videoRef.current;
    if (!video || status !== 'ready') return;
    const resume = readResumePosition();
    if (resume > 0 && resume < video.duration && Math.abs(video.currentTime - resume) > 0.25) {
      video.currentTime = resume;
    }
  }

  function onVideoError() {
    const video = videoRef.current;
    if (!source) return;
    fail({ reason: 'decode-error', fileName: source.fileName, code: video?.error?.code });
  }

  function togglePlay() {
    const video = videoRef.current;
    if (!video || status !== 'ready') return;
    setPlayError('');
    if (video.paused) {
      video.play()
        .then(() => { setPlaying(true); setNotice(''); })
        .catch(() => { setPlaying(false); setPlayError('瀏覽器拒絕播放此檔案，影片沒有開始。'); });
    } else {
      video.pause();
      setPlaying(false);
    }
  }

  function seek(time: number) {
    const video = videoRef.current;
    const span = duration || video?.duration || 0;
    if (!video || !span) return;
    video.currentTime = Math.max(0, Math.min(span, time));
    setCurrentTime(video.currentTime);
    rememberPosition(video.currentTime);
  }

  function toggleExpand() {
    // Fullscreen the whole block, not just the frame, so the controls stay reachable.
    const block = blockRef.current;
    if (expanded) {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => { /* in-page zoom is the fallback */ });
      setExpanded(false);
      return;
    }
    setExpanded(true);
    if (block && document.fullscreenEnabled) void block.requestFullscreen().catch(() => { /* in-page zoom already applied */ });
  }

  function selectToken(token: string, cue: VttCue) {
    const video = videoRef.current;
    if (video && !video.paused) { video.pause(); setPlaying(false); rememberPosition(video.currentTime); }
    setSelection({ token, cue });
    setNotice('');
  }

  function markHighlight() {
    if (!selection) return;
    const word = normalizeWordToken(selection.token);
    if (!word) return;
    if (highlights.some(item => normalizeWordToken(item.word) === word && item.start === selection.cue.start)) {
      setNotice('這個重點已經在同一句標記過了。');
      return;
    }
    addHighlight({
      word: selection.token.trim(),
      sentence: selection.cue.text,
      start: selection.cue.start,
      end: selection.cue.end,
      entryId: selectedEntry?.id,
    });
    setNotice(`已標為重點：「${selection.token.trim()}」。重點只存在於本次工作階段，未寫入詞冊。`);
  }

  function toggleWordbookFavorite() {
    if (!selectedEntry) return;
    const starred = !selectedEntry.favorite;
    if (onStar(selectedEntry.id, starred)) setNotice(starred ? `已收藏「${selectedEntry.term}」到詞冊。` : `已取消收藏「${selectedEntry.term}」。`);
    else setNotice('收藏未儲存：詞冊目前為唯讀狀態。');
  }

  function bookmarkNow() {
    addBookmark(currentTime);
    setNotice(`已新增 ${formatTimecode(currentTime)} 時間點書籤。`);
  }

  if (status === 'idle' || !source) {
    return (
      <section className="lxm-block" data-testid="lexicon-media-stage" data-lxm-status="idle" aria-labelledby="lxm-title">
        <div className="lxm-head">
          <h2 id="lxm-title" className="lxm-title">影音共學</h2>
          <span className="lxm-badge">本機檔案 · 不上傳</span>
        </div>
        <div className="lxm-empty" data-lxm-empty>
          <label className="lxm-file lxm-file-primary" data-lxm-choose>
            選擇本機影片
            <input type="file" accept={VIDEO_ACCEPT} data-lxm-video-input onChange={event => { pickVideo(event.target.files?.[0]); event.target.value = ''; }} />
          </label>
          <p className="lxm-empty-note" data-lxm-empty-note>支援 MP4（優先 H.264／AAC）、WebM、MOV（best-effort）。影片只在本機播放，不會上傳；重新整理後需要重新選擇檔案。</p>
          {failure && <p className="lxm-error" role="alert" data-lxm-failure={failure.reason}>{formatMediaError(failure)}</p>}
        </div>
      </section>
    );
  }

  return (
    <section ref={blockRef} className="lxm-block" data-testid="lexicon-media-stage" data-lxm-status={status} data-lxm-failure={failure?.reason} data-lxm-kind={source.kind} data-lxm-prediction={source.prediction || 'none'} aria-labelledby="lxm-title">
      <div className="lxm-head">
        <h2 id="lxm-title" className="lxm-title">影音共學</h2>
        <span className="lxm-badge" data-lxm-file title={source.fileName}>{source.fileName}</span>
      </div>

      <div ref={frameRef} className={`lxm-frame${expanded ? ' is-expanded' : ''}`} data-lxm-frame data-lxm-expanded={expanded ? 'on' : undefined}>
        <video
          ref={videoRef}
          className="lxm-video"
          data-lxm-video
          data-lxm-hidden={annotating ? 'on' : undefined}
          src={source.url}
          playsInline
          preload="metadata"
          aria-label={`本機影片 ${source.fileName}`}
          onLoadedMetadata={onLoadedMetadata}
          onDurationChange={onDurationChange}
          onLoadedData={onLoadedData}
          onError={onVideoError}
          onTimeUpdate={syncFromVideo}
          onSeeked={syncFromVideo}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onClick={togglePlay}
        />
        {subtitlesOn && activeCue && status === 'ready' && <p className="lxm-cue" data-lxm-cue>{activeCue.text}</p>}
        {status === 'probing' && <p className="lxm-frame-hint">正在檢查影像軌…</p>}
      </div>

      {annotating && status === 'ready' && <FrameAnnotator videoRef={videoRef} frameRef={frameRef} onClose={() => { setAnnotating(false); syncFromVideo(); }} />}

      {failure ? (
        <p className="lxm-error" role="alert" data-lxm-state data-lxm-failure={failure.reason}>{formatMediaError(failure)}</p>
      ) : playError ? (
        <p className="lxm-error" role="alert" data-lxm-state>{playError}</p>
      ) : status === 'probing' ? (
        <p className="lxm-notice" role="status" data-lxm-state>正在確認此檔案可以解碼…</p>
      ) : notice ? (
        <p className="lxm-notice" role="status" data-lxm-state>{notice}</p>
      ) : null}

      {failure ? (
        <div className="lxm-row" data-pet-safe-region="interactive">
          <label className="lxm-file" data-lxm-choose>重新選擇影片
            <input type="file" accept={VIDEO_ACCEPT} data-lxm-video-input onChange={event => { pickVideo(event.target.files?.[0]); event.target.value = ''; }} />
          </label>
          <button type="button" className="lxm-btn" data-lxm-release onClick={releaseMedia}>移除影片</button>
        </div>
      ) : (
        <>
          <div className="lxm-row" data-pet-safe-region="interactive">
            <button type="button" className="lxm-btn is-primary" data-lxm-play aria-pressed={playing} aria-label={playing ? '暫停' : '播放'} disabled={status !== 'ready'} onClick={togglePlay}>{playing ? 'Ⅱ' : '▶'}</button>
            <button type="button" className="lxm-btn" data-lxm-back aria-label={`往前 ${SKIP_SECONDS} 秒`} disabled={status !== 'ready'} onClick={() => seek(currentTime - SKIP_SECONDS)}>−{SKIP_SECONDS}</button>
            <button type="button" className="lxm-btn" data-lxm-forward aria-label={`往後 ${SKIP_SECONDS} 秒`} disabled={status !== 'ready'} onClick={() => seek(currentTime + SKIP_SECONDS)}>+{SKIP_SECONDS}</button>
            <input
              type="range"
              className="lxm-range lxm-timeline"
              data-lxm-timeline
              min={0}
              max={duration || 0}
              step={0.1}
              value={Math.min(currentTime, duration || 0)}
              disabled={status !== 'ready'}
              aria-label="播放位置"
              onChange={event => seek(Number(event.target.value))}
            />
            <output className="lxm-clock" data-lxm-clock>{formatTimecode(currentTime)} / {formatTimecode(duration)}</output>
          </div>

          <div className="lxm-row" data-pet-safe-region="interactive">
            <button type="button" className="lxm-btn" data-lxm-mute aria-pressed={muted} aria-label={muted ? '取消靜音' : '靜音'} disabled={status !== 'ready'} onClick={() => setMuted(value => !value)}>{muted ? '靜音中' : '音量'}</button>
            <input
              type="range"
              className="lxm-range lxm-volume"
              data-lxm-volume
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              disabled={status !== 'ready'}
              aria-label="音量"
              onChange={event => { setVolume(Number(event.target.value)); setMuted(false); }}
            />
            <select className="lxm-select" data-lxm-rate aria-label="播放速度" disabled={status !== 'ready'} value={rate} onChange={event => setRate(Number(event.target.value))}>
              {RATES.map(value => <option key={value} value={value}>{value}×</option>)}
            </select>
            <button
              type="button"
              className={`lxm-btn${subtitlesOn ? ' is-on' : ''}`}
              data-lxm-subtitles
              aria-pressed={subtitlesOn}
              disabled={!cues.length}
              onClick={() => setSubtitlesOn(value => !value)}
            >字幕</button>
            <button type="button" className="lxm-btn" data-lxm-expand aria-pressed={expanded} aria-label={expanded ? '結束放大檢視' : '放大檢視'} onClick={toggleExpand}>{expanded ? '縮小' : '放大'}</button>
          </div>

          <div className="lxm-row" data-pet-safe-region="interactive">
            <label className="lxm-file" data-lxm-choose>換片
              <input type="file" accept={VIDEO_ACCEPT} data-lxm-video-input onChange={event => { pickVideo(event.target.files?.[0]); event.target.value = ''; }} />
            </label>
            <label className="lxm-file" data-lxm-choose-vtt>載入 VTT 字幕
              <input type="file" accept=".vtt,text/vtt" data-lxm-vtt-input onChange={event => { void pickSubtitles(event.target.files?.[0]); event.target.value = ''; }} />
            </label>
            <button type="button" className="lxm-btn" data-lxm-bookmark disabled={status !== 'ready'} onClick={bookmarkNow}>書籤此時間</button>
            <button type="button" className="lxm-btn" data-lxm-annotate disabled={status !== 'ready'} onClick={() => setAnnotating(true)}>劃重點</button>
            <button type="button" className="lxm-btn" data-lxm-release onClick={releaseMedia}>移除影片</button>
          </div>

          {cues.length > 0 && (
            <section className="lxm-panel" aria-label="字幕重點" data-lxm-transcript>
              <div className="lxm-panel-head">
                <h3>字幕{subtitleName ? ` · ${subtitleName}` : ''}</h3>
                <small>點單字會暫停並顯示語境</small>
              </div>
              <div className="lxm-lines">
                {cues.map(cue => (
                  <div className={`lxm-line${activeCue === cue ? ' is-active' : ''}`} key={cue.start} data-lxm-line={cue.start}>
                    <button type="button" className="lxm-timecode" data-lxm-jump aria-label={`跳至 ${formatTimecode(cue.start)}`} onClick={() => seek(cue.start)}>{formatTimecode(cue.start)}</button>
                    <span className="lxm-words">
                      {splitCueTokens(cue.text).map((token, index) => (
                        token.trim()
                          ? <button
                              type="button"
                              key={`${cue.start}-${index}`}
                              className={`lxm-word${selection?.token === token && selection.cue.start === cue.start ? ' is-selected' : ''}`}
                              data-lxm-word={token}
                              onClick={() => selectToken(token, cue)}
                            >{token}</button>
                          : <span key={`${cue.start}-${index}`}>{token}</span>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="lxm-panel" aria-label="選取內容" data-lxm-selection>
            {selection ? (
              <>
                <p className="lxm-selection-word" data-lxm-selection-word>{selection.token.trim()}</p>
                <blockquote className="lxm-selection-sentence" data-lxm-selection-sentence>{selection.cue.text}</blockquote>
                <p className="lxm-selection-time" data-lxm-selection-time>{formatTimecode(selection.cue.start)} – {formatTimecode(selection.cue.end)}</p>
                <div className="lxm-row">
                  <button type="button" className="lxm-btn is-primary" data-lxm-highlight onClick={markHighlight}>標為重點</button>
                  {selectedEntry ? (
                    <button
                      type="button"
                      className="lxm-btn"
                      data-lxm-wordbook-favorite
                      aria-pressed={selectedEntry.favorite}
                      disabled={readOnly}
                      onClick={toggleWordbookFavorite}
                    >{selectedEntry.favorite ? '★ 已收藏於詞冊' : '☆ 收藏到詞冊'}</button>
                  ) : (
                    <span className="lxm-hint" data-lxm-wordbook-miss>詞冊中沒有這個詞，重點只會留在本次工作階段。</span>
                  )}
                </div>
              </>
            ) : (
              <p className="lxm-hint">{cues.length ? '尚未選擇單字。點字幕中的任一個詞查看原句與時間戳。' : '尚未載入字幕。沒有字幕時，仍可用「書籤此時間」記錄時間點並加上文字備註。'}</p>
            )}
          </section>

          {(highlights.length > 0 || bookmarks.length > 0) && (
            <section className="lxm-panel" aria-label="本次工作階段的重點與書籤" data-lxm-marks>
              {highlights.length > 0 && (
                <ul className="lxm-list" data-lxm-highlights>
                  {highlights.map(item => (
                    <li key={item.id} data-lxm-highlight-row>
                      <button type="button" className="lxm-timecode" onClick={() => seek(item.start)} aria-label={`跳至 ${formatTimecode(item.start)}`}>{formatTimecode(item.start)}</button>
                      <b>{item.word}</b>
                      <span>{item.sentence}</span>
                      <button type="button" className="lxm-mini" data-lxm-highlight-remove aria-label={`移除重點 ${item.word}`} onClick={() => removeHighlight(item.id)}>×</button>
                    </li>
                  ))}
                </ul>
              )}
              {bookmarks.length > 0 && (
                <ul className="lxm-list" data-lxm-bookmarks>
                  {bookmarks.map(item => (
                    <li key={item.id} data-lxm-bookmark-row>
                      <button type="button" className="lxm-timecode" onClick={() => seek(item.time)} aria-label={`跳至 ${formatTimecode(item.time)}`}>{formatTimecode(item.time)}</button>
                      <input
                        className="lxm-note"
                        data-lxm-bookmark-note
                        value={item.note}
                        placeholder="文字備註"
                        aria-label={`${formatTimecode(item.time)} 書籤備註`}
                        onChange={event => editBookmark(item.id, event.target.value)}
                      />
                      <button type="button" className="lxm-mini" data-lxm-bookmark-remove aria-label={`移除 ${formatTimecode(item.time)} 書籤`} onClick={() => removeBookmark(item.id)}>×</button>
                    </li>
                  ))}
                </ul>
              )}
              <p className="lxm-hint" data-lxm-marks-note>以上重點與書籤只存在於本次工作階段，未寫入詞冊，也未標記任何詞為已掌握。</p>
            </section>
          )}
        </>
      )}
    </section>
  );
}
