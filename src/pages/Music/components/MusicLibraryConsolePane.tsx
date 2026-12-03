import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getTrackDisplayTitle, useMusicStore } from '@/store/musicStore';

function duration(seconds?: number) {
  if (!Number.isFinite(seconds) || !seconds) return '--:--';
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

export function MusicLibraryConsolePane() {
  const navigate = useNavigate();
  const fileInput = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const tracks = useMusicStore((state) => state.tracks);
  const currentTrackId = useMusicStore((state) => state.currentTrackId);
  const queueTrackIds = useMusicStore((state) => state.queueTrackIds);
  const playbackSource = useMusicStore((state) => state.playbackSource);
  const playFromSource = useMusicStore((state) => state.playFromSource);
  const removeFromQueue = useMusicStore((state) => state.removeFromQueue);
  const uploadFiles = useMusicStore((state) => state.uploadFiles);

  const upcoming = useMemo(() => {
    const ids = queueTrackIds ?? tracks.map((track) => track.id);
    const currentIndex = currentTrackId ? ids.indexOf(currentTrackId) : -1;
    const upcomingIds = currentIndex >= 0 ? ids.slice(currentIndex + 1) : ids;
    return upcomingIds.map((id) => tracks.find((track) => track.id === id)).filter(Boolean);
  }, [currentTrackId, queueTrackIds, tracks]);

  const filteredTracks = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    if (!normalized) return tracks;
    return tracks.filter((track) => `${getTrackDisplayTitle(track)} ${track.artist || ''}`.toLocaleLowerCase().includes(normalized));
  }, [query, tracks]);

  const openTrack = (trackId: string, queue: string[]) => {
    playFromSource(trackId, { type: 'library' }, queue);
    navigate(`/music/listen/${encodeURIComponent(trackId)}`);
  };

  return (
    <div className="hifi-library" data-testid="bard-music-library">
      <section className="hifi-library__section">
        <header><div><span>UP NEXT</span><h2>接下来</h2></div><strong>{upcoming.length} 首</strong></header>
        {upcoming.length === 0 ? <div className="hifi-library__empty">队列已播放完毕</div> : (
          <div className="hifi-library__list">
            {upcoming.map((item, index) => item && (
              <div className="hifi-library__row" key={item.id}>
                <button type="button" className="hifi-library__track" onClick={() => openTrack(item.id, queueTrackIds ?? tracks.map((track) => track.id))}>
                  <span className="hifi-library__index">{String(index + 1).padStart(2, '0')}</span>
                  <span><strong>{getTrackDisplayTitle(item)}</strong><small>{item.artist || '本地音乐'} · {duration(item.duration)}</small></span>
                </button>
                <button type="button" className="hifi-library__remove" onClick={() => removeFromQueue(item.id)} aria-label={`从接下来移除 ${getTrackDisplayTitle(item)}`}>×</button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="hifi-library__section">
        <header><div><span>MUSIC LIBRARY</span><h2>音乐库</h2></div><strong>{tracks.length} 首</strong></header>
        <div className="hifi-library__tools">
          <label><span>搜索</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜寻歌曲或艺人" /></label>
          <button type="button" onClick={() => fileInput.current?.click()}>＋ 汇入音乐</button>
          <input ref={fileInput} hidden type="file" multiple accept="audio/*,.mp3,.m4a,.wav,.ogg,.flac" onChange={async (event) => {
            const files = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = '';
            if (files.length) await uploadFiles(files);
          }} />
        </div>
        {filteredTracks.length === 0 ? <div className="hifi-library__empty">没有符合条件的歌曲</div> : (
          <div className="hifi-library__list">
            {filteredTracks.map((item, index) => (
              <button type="button" className={`hifi-library__track hifi-library__track--full${item.id === currentTrackId ? ' is-current' : ''}`} key={item.id} onClick={() => openTrack(item.id, filteredTracks.map((track) => track.id))}>
                <span className="hifi-library__index">{String(index + 1).padStart(2, '0')}</span>
                <span><strong>{getTrackDisplayTitle(item)}</strong><small>{item.artist || '本地音乐'} · {duration(item.duration)}</small></span>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
