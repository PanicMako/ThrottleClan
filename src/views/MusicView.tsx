// Music: YouTube Music, free internet radio and your own files, with a
// Spotify-style library (liked songs, playlists, recently played). Ducked under
// navigation prompts and group voice, controlled from helmet/handlebar buttons.
import { Icon } from '../components/Icon';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMusic } from '../state/hooks';
import { music, searchRadio, tracksFromFiles, searchSongs, trendingSongs, searchArchive, archiveTracks, type Track, type ArchiveAlbum } from '../lib/music';
import { Section, Segmented, Empty } from '../components/ui';
import { searchYtMusic, YT_PICKS } from '../lib/ytmusic';
import { toast } from '../state/app';
import { library, useLibrary, type Playlist } from '../lib/library';
import { spotify, useSpotify, type SpotifyPlaylist } from '../lib/spotify';
import { SpotifySetup } from '../components/SpotifySetup';

// Time zone is a better hint than UI language (lots of Indian riders run en-US).
const TZ_COUNTRY: Record<string, string> = { 'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN', 'Asia/Dubai': 'AE', 'Asia/Singapore': 'SG', 'Asia/Kathmandu': 'NP', 'Asia/Colombo': 'LK', 'Asia/Dhaka': 'BD', 'Europe/London': 'GB', 'Europe/Berlin': 'DE', 'Europe/Paris': 'FR', 'Europe/Madrid': 'ES', 'Europe/Rome': 'IT', 'Australia/Sydney': 'AU', 'Asia/Tokyo': 'JP' };
function guessCountry() {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return TZ_COUNTRY[tz] ?? (navigator.language.split('-')[1] ?? 'IN').toUpperCase();
}

const GENRES = ['bollywood', 'rock', 'pop', 'lofi', 'classic rock', 'electronic', 'jazz', 'news', 'hindi', 'tamil', 'telugu', 'punjabi'];

export function MusicView() {
  const [tab, setTab] = useState<'songs' | 'library' | 'radio' | 'files' | 'queue'>('songs');
  const m = useMusic();
  const [big, setBig] = useState(false);
  const [top, setTop] = useState('');
  const playing = !!m.queue[m.index];
  return (
    <div className="panel-scroll">
      <div className="panel-title">
        <h2>Music</h2>
      </div>
      {/* Search comes first; the player stays small until you open it. */}
      <form
        className="music-search"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          const text = top.trim();
          if (!text) return;
          setTab('songs');
          // The Songs tab may mount now; give it a moment to listen.
          setTimeout(() => window.dispatchEvent(new CustomEvent('convoy:music-search', { detail: text })), 0);
        }}
      >
        <Icon.search />
        <input value={top} onChange={(e) => setTop(e.target.value)} placeholder="Search songs, artists, albums" aria-label="Search music" enterKeyHint="search" />
        {top && (
          <button type="button" className="ms-clear" aria-label="Clear" onClick={() => setTop('')}>✕</button>
        )}
      </form>
      {playing &&
        (big ? (
          <>
            <NowPlaying onQueue={() => setTab('queue')} />
            <button className="link np-toggle" onClick={() => setBig(false)}>Hide player ▴</button>
          </>
        ) : (
          <div className="np-mini-wrap">
            <NowPlaying compact />
            <button className="np-open" onClick={() => setBig(true)} aria-label="Open the full player">▾</button>
          </div>
        ))}
      <Segmented
        value={tab === 'queue' ? ('' as typeof tab) : tab}
        onChange={setTab}
        options={[
          { value: 'songs', label: 'Search' },
          { value: 'library', label: 'Library' },
          { value: 'radio', label: 'Radio' },
          { value: 'files', label: 'Files' },
        ]}
      />
      {tab === 'songs' && <SongsTab />}
      {tab === 'library' && <LibraryTab />}
      {tab === 'radio' && <RadioTab />}
      {tab === 'files' && <FilesTab />}
      {tab === 'queue' && <QueueTab onBack={() => setTab('songs')} />}
      <p className="muted small">
        Music dips automatically when navigation speaks or a rider talks. Helmet and handlebar media buttons control it (unless set to
        push-to-talk in Settings).
      </p>
    </div>
  );
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function NowPlaying({ compact, onQueue }: { compact?: boolean; onQueue?: () => void }) {
  const m = useMusic();
  const lib = useLibrary();
  const [adding, setAdding] = useState(false);
  const t = m.queue[m.index];
  const sub = m.error ?? (m.loading ? 'Buffering…' : t ? t.artist || (t.kind === 'radio' ? 'Live radio' : '') : 'Pick a song, a station or your own files');
  const controls = (
    <div className="np-controls">
      <button className="np-skip" onClick={() => music.prev()} aria-label="Previous"><Icon.back /></button>
      <button className="np-play" onClick={() => music.toggle()} aria-label={m.playing ? 'Pause' : 'Play'}>{m.playing ? <Icon.pause /> : <Icon.play />}</button>
      <button className="np-skip next" onClick={() => music.next()} aria-label="Next"><Icon.back /></button>
    </div>
  );
  if (compact)
    return (
      <div className="now-playing compact">
        <div className="np-art">{t?.art ? <img src={t.art} alt="" onError={(e) => ((e.target as HTMLImageElement).style.display = 'none')} /> : <span aria-hidden>🎧</span>}</div>
        <div className="np-info">
          <b>{t ? t.title : 'Nothing playing'}</b>
          <small>{sub}</small>
        </div>
        {controls}
      </div>
    );
  const bg = t?.art;
  return (
    <div className="np-hero">
      {bg ? <div className="np-bg" style={{ backgroundImage: `url(${bg})` }} /> : null}
      <div className={`np-cover ${bg ? '' : 'emo'}`} style={bg ? { backgroundImage: `url(${bg})` } : undefined}>
        {!bg && <span className="np-emo" aria-hidden>🎧</span>}
        {t?.kind === 'radio' && <span className="np-live">● Live</span>}
      </div>
      <div className="np-row">
        <div className="np-info">
          <b>{t ? t.title : 'Nothing playing'}</b>
          <small>{sub}</small>
        </div>
        {t?.kind === 'radio' ? (
          <button className="np-fav" aria-label="Save station" onClick={() => music.toggleFavorite(t)}>{m.favorites.some((f) => f.id === t.id) ? '★' : '☆'}</button>
        ) : t && library.canSave(t) ? (
          <>
            <button className="np-fav" aria-label="Add to playlist" onClick={() => setAdding(true)}>＋</button>
            <button className={`np-fav heart ${lib.liked.some((x) => x.id === t.id) ? 'on' : ''}`} aria-label={lib.liked.some((x) => x.id === t.id) ? 'Unlike' : 'Like'} aria-pressed={lib.liked.some((x) => x.id === t.id)} onClick={() => library.toggleLike(t)}>{lib.liked.some((x) => x.id === t.id) ? '♥' : '♡'}</button>
          </>
        ) : null}
      </div>
      {t?.kind !== 'radio' && (
        <div className="np-seek">
          <input type="range" min={0} max={Math.max(1, m.duration)} step={1} value={m.position} onChange={(e) => music.seek(Number(e.target.value))} aria-label="Seek" />
          <span>{fmt(m.position)}</span>
          <span>{m.duration > 0 ? fmt(m.duration) : '--:--'}</span>
        </div>
      )}
      {controls}
      <div className="np-extra">
        <span aria-hidden>🔈</span>
        <input type="range" min={0} max={1} step={0.05} value={m.volume} onChange={(e) => music.setVolume(Number(e.target.value))} aria-label="Volume" />
        <button className={`np-rep ${m.shuffle ? 'on' : ''}`} aria-pressed={m.shuffle} onClick={() => music.setFlags({ shuffle: !m.shuffle })}>Shuffle</button>
        <button className={`np-rep ${m.repeat ? 'on' : ''}`} aria-pressed={m.repeat} onClick={() => music.setFlags({ repeat: !m.repeat })}>Repeat</button>
      </div>
      {onQueue && m.queue.length > 0 && (
        <button className="np-next" onClick={onQueue}>
          <span>Up next</span>
          <b>{m.queue[m.index + 1]?.title ?? (m.repeat ? m.queue[0]?.title : 'End of queue')}</b>
          <small>{m.queue.length} in queue ›</small>
        </button>
      )}
      {adding && t && <AddToPlaylist track={t} onClose={() => setAdding(false)} />}
    </div>
  );
}

const SONG_GENRES = ['Electronic', 'Hip-Hop/Rap', 'Rock', 'Pop', 'Lo-Fi', 'Alternative', 'World', 'Ambient'];

function SongsTab() {
  const [q, setQ] = useState('');
  const [genre, setGenre] = useState<string | null>(null);
  const [yt, setYt] = useState<Track[]>([]);
  const [ytErr, setYtErr] = useState<string | null>(null);
  const [songs, setSongs] = useState<Track[] | null>(null);
  const [albums, setAlbums] = useState<ArchiveAlbum[]>([]);
  const [title, setTitle] = useState('Trending this week');
  const [busy, setBusy] = useState(false);
  const ctl = useRef<AbortController | null>(null);

  const run = async (label: string, work: (s: AbortSignal) => Promise<void>) => {
    ctl.current?.abort();
    const c = (ctl.current = new AbortController());
    setBusy(true);
    setTitle(label);
    try {
      await work(c.signal);
    } catch (e) {
      if (!c.signal.aborted) toast((e as Error).message, 'error');
    } finally {
      if (!c.signal.aborted) setBusy(false);
    }
  };
  const search = (term = q) => {
    const text = term.trim();
    if (!text) return;
    setQ(text);
    setGenre(null);
    void run(`Results for “${text}”`, async (sig) => {
      const [y, a, b] = await Promise.allSettled([searchYtMusic(text, sig), searchSongs(text, sig), searchArchive(text, sig)]);
      setYt(y.status === 'fulfilled' ? y.value : []);
      setYtErr(y.status === 'rejected' ? (y.reason as Error).message : null);
      setSongs(a.status === 'fulfilled' ? a.value : []);
      setAlbums(b.status === 'fulfilled' ? b.value : []);
    });
  };
  const trending = (g: string | null) => {
    setGenre(g);
    void run(g ? `Trending · ${g}` : 'Trending this week', async (sig) => {
      setYt([]);
      setSongs(await trendingSongs(g ?? undefined, sig));
      setAlbums([]);
    });
  };
  useEffect(() => {
    search(YT_PICKS[0]);
    const on = (e: Event) => search((e as CustomEvent<string>).detail);
    window.addEventListener('convoy:music-search', on);
    return () => (window.removeEventListener('convoy:music-search', on), ctl.current?.abort());
  }, []);

  const playAlbum = async (a: ArchiveAlbum) => {
    try {
      const tracks = await archiveTracks(a);
      if (!tracks.length) return toast('No playable tracks in this item', 'error');
      music.setQueue(tracks);
      toast(`Playing ${tracks.length} track${tracks.length > 1 ? 's' : ''} from ${a.title}`, 'success');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  return (
    <Section title={busy ? 'Searching…' : title}>
      <div className="genre-chips">
        {YT_PICKS.map((p) => (
          <button key={p} className={`sb-chip ${q === p && !genre ? 'on' : ''}`} onClick={() => search(p)}>{p}</button>
        ))}
      </div>
      {yt.length > 0 && (
        <>
          <div className="row gap yt-head">
            <h4 className="sub-head grow"><span className="yt-badge">▶</span> YouTube Music</h4>
            <button className="xs" onClick={() => music.setQueue(yt)}>▶ Play all</button>
          </div>
          <SongList list={yt} />
        </>
      )}
      {ytErr && <p className="muted small">YouTube Music: {ytErr}</p>}
      <h4 className="sub-head">Free &amp; independent</h4>
      <div className="genre-chips">
        {SONG_GENRES.map((g) => (
          <button key={g} className={`sb-chip ${genre === g ? 'on' : ''}`} onClick={() => trending(g)}>{g}</button>
        ))}
      </div>
      {songs === null ? (
        <Empty>Loading…</Empty>
      ) : (
        <>
          {songs.length > 0 && !yt.length && (
            <div className="row gap">
              <button className="xs" onClick={() => music.setQueue(songs)}>▶ Play all</button>
              <button className="xs ghost" onClick={() => (music.setFlags({ shuffle: true }), music.setQueue(songs, Math.floor(Math.random() * songs.length)))}>Shuffle</button>
            </div>
          )}
          <SongList list={songs} />
          {albums.length > 0 && (
            <>
              <h4 className="sub-head">Internet Archive · albums &amp; recordings</h4>
              <div className="station-list">
                {albums.map((a) => (
                  <button key={a.id} className="station" onClick={() => void playAlbum(a)}>
                    <span className="st-art"><img src={a.art} alt="" loading="lazy" onError={(e) => ((e.target as HTMLImageElement).style.display = 'none')} /></span>
                    <span className="grow">
                      <b>{a.title}</b>
                      <small>{a.artist ?? 'Internet Archive'}</small>
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
          {!songs.length && !albums.length && !yt.length && <Empty>Nothing found. Try an artist name or a genre.</Empty>}
        </>
      )}
      <p className="muted small">Mainstream songs come from YouTube Music. Independent artists stream from Audius and the Internet Archive.</p>
    </Section>
  );
}

function SongList({ list, onRemove }: { list: Track[]; onRemove?: (t: Track) => void }) {
  const m = useMusic();
  const lib = useLibrary();
  const [adding, setAdding] = useState<Track | null>(null);
  const cur = m.queue[m.index];
  return (
    <div className="station-list">
      {list.map((t, i) => {
        const liked = lib.liked.some((x) => x.id === t.id);
        const saveable = library.canSave(t);
        return (
          <div key={t.id} className={`song-row ${cur?.id === t.id ? 'on' : ''}`}>
            <button className="station" onClick={() => music.setQueue(list, i)}>
              <span className="st-art">{t.art ? <img src={t.art} alt="" loading="lazy" onError={(e) => ((e.target as HTMLImageElement).style.display = 'none')} /> : '♪'}</span>
              <span className="grow">
                <b>{t.title}</b>
                <small>{[t.artist, t.meta].filter(Boolean).join(' · ')}</small>
              </span>
              {cur?.id === t.id && m.playing && <span className="eq"><i /><i /><i /></span>}
            </button>
            {saveable && (
              <button className={`song-act heart ${liked ? 'on' : ''}`} aria-label={liked ? `Unlike ${t.title}` : `Like ${t.title}`} aria-pressed={liked} onClick={() => library.toggleLike(t)}>{liked ? '♥' : '♡'}</button>
            )}
            {onRemove ? (
              <button className="song-act" aria-label={`Remove ${t.title}`} onClick={() => onRemove(t)}>✕</button>
            ) : saveable ? (
              <button className="song-act" aria-label={`Add ${t.title} to a playlist`} onClick={() => setAdding(t)}>＋</button>
            ) : null}
          </div>
        );
      })}
      {adding && <AddToPlaylist track={adding} onClose={() => setAdding(null)} />}
    </div>
  );
}

/** Sheet: put a song in one of your playlists, or start a new one with it. */
function AddToPlaylist({ track, onClose }: { track: Track; onClose: () => void }) {
  const lib = useLibrary();
  const [name, setName] = useState('');
  const create = () => {
    const p = library.createPlaylist(name || 'My playlist', track);
    toast(`Added to ${p.name}`, 'success');
    onClose();
  };
  return (
    <div className="modal-back" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal pl-pick" role="dialog" aria-modal="true" aria-label="Add to playlist">
        <h3>Add to playlist</h3>
        <p className="muted small pl-pick-song">{track.title}{track.artist ? ` · ${track.artist}` : ''}</p>
        <div className="search">
          <input placeholder="New playlist name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && create()} autoFocus />
          <button className="primary" onClick={create}>Create</button>
        </div>
        {lib.playlists.length > 0 && (
          <div className="station-list">
            {lib.playlists.map((p) => {
              const has = p.tracks.some((x) => x.id === track.id);
              return (
                <button key={p.id} className="station" disabled={has} onClick={() => (library.addTo(p.id, track), toast(`Added to ${p.name}`, 'success'), onClose())}>
                  <PlaylistArt p={p} />
                  <span className="grow">
                    <b>{p.name}</b>
                    <small>{has ? 'Already in here' : `${p.tracks.length} song${p.tracks.length === 1 ? '' : 's'}`}</small>
                  </span>
                </button>
              );
            })}
          </div>
        )}
        <button className="ghost" onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}

/** Spotify-style cover: the first four songs' art in a 2×2 grid. */
function PlaylistArt({ p, big }: { p: Playlist; big?: boolean }) {
  const arts = p.tracks.map((t) => t.art).filter(Boolean).slice(0, 4) as string[];
  return (
    <span className={`st-art pl-art ${big ? 'big' : ''} ${arts.length >= 4 ? 'quad' : ''}`}>
      {arts.length >= 4 ? arts.map((a, i) => <img key={i} src={a} alt="" loading="lazy" />) : arts[0] ? <img src={arts[0]} alt="" loading="lazy" /> : '♫'}
    </span>
  );
}

function LibraryTab() {
  const lib = useLibrary();
  const [open, setOpen] = useState<string | null>(null);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  if (open === 'liked') return <TrackPage title="Liked songs" sub={`${lib.liked.length} songs`} tracks={lib.liked} onBack={() => setOpen(null)} onRemove={(t) => library.toggleLike(t)} liked />;
  const pl = lib.playlists.find((p) => p.id === open);
  if (pl) return <PlaylistPage p={pl} onBack={() => setOpen(null)} />;
  if (open?.startsWith('sp:')) return <SpotifyPage which={open.slice(3)} onBack={() => setOpen(null)} />;
  const create = () => {
    const p = library.createPlaylist(name || 'My playlist');
    setName('');
    setNaming(false);
    setOpen(p.id);
  };
  return (
    <>
      <div className="lib-grid">
        <button className="lib-tile liked" onClick={() => setOpen('liked')}>
          <span className="lib-heart">♥</span>
          <b>Liked songs</b>
          <small>{lib.liked.length} song{lib.liked.length === 1 ? '' : 's'}</small>
        </button>
        {lib.playlists.map((p) => (
          <button key={p.id} className="lib-tile" onClick={() => setOpen(p.id)}>
            <PlaylistArt p={p} big />
            <b>{p.name}</b>
            <small>{p.tracks.length} song{p.tracks.length === 1 ? '' : 's'}</small>
          </button>
        ))}
        {naming ? (
          <div className="lib-tile new">
            <input placeholder="Playlist name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && create()} autoFocus aria-label="Playlist name" />
            <div className="row gap">
              <button className="xs primary grow" onClick={create}>Create</button>
              <button className="xs ghost" onClick={() => setNaming(false)}>Cancel</button>
            </div>
          </div>
        ) : (
          <button className="lib-tile new" onClick={() => setNaming(true)}>
            <span className="lib-plus">＋</span>
            <b>New playlist</b>
            <small>For the ghats, the highway…</small>
          </button>
        )}
      </div>
      <SpotifyShelf onOpen={(id) => setOpen(`sp:${id}`)} />
      <Section title="Recently played" right={lib.recent.length ? <button className="xs ghost" onClick={() => library.clearRecent()}>Clear</button> : undefined}>
        {lib.recent.length ? <SongList list={lib.recent} /> : <Empty>Songs you play show up here.</Empty>}
      </Section>
      {!lib.liked.length && !lib.playlists.length && <p className="muted small">Tap ♡ on any song to like it, or ＋ to put it in a playlist. Everything is saved on this device.</p>}
    </>
  );
}

/** Spotify playlists cached for this session, so going back and forth is instant. */
let spLists: SpotifyPlaylist[] | null = null;
const spTracks = new Map<string, Track[]>();

function SpotifyShelf({ onOpen }: { onOpen: (id: string) => void }) {
  const sp = useSpotify();
  const [lists, setLists] = useState<SpotifyPlaylist[] | null>(spLists);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!sp.user || lists) return;
    spotify
      .playlists()
      .then((l) => setLists((spLists = l)))
      .catch((e) => setErr((e as Error).message));
  }, [sp.user, lists]);
  useEffect(() => {
    if (!sp.user) setLists((spLists = null));
  }, [sp.user]);

  if (!sp.user)
    return (
      <Section title="Spotify">
        <SpotifySetup compact />
      </Section>
    );
  return (
    <Section title="From Spotify" right={<small className="muted">{sp.user.name}</small>}>
      {err && <p className="sp-err">{err}</p>}
      <div className="lib-grid">
        <button className="lib-tile sp" onClick={() => onOpen('liked')}>
          <span className="lib-heart">♥</span>
          <b>Liked on Spotify</b>
          <small>Your saved songs</small>
        </button>
        {(lists ?? []).map((p) => (
          <button key={p.id} className="lib-tile" onClick={() => onOpen(p.id)}>
            <span className="st-art pl-art big">{p.art ? <img src={p.art} alt="" loading="lazy" /> : '♫'}</span>
            <b>{p.name}</b>
            <small>{p.count ? `${p.count} songs` : p.owner ?? 'Playlist'}</small>
          </button>
        ))}
        {!lists && !err && <div className="lib-tile sk" aria-label="Loading playlists" />}
      </div>
    </Section>
  );
}

function SpotifyPage({ which, onBack }: { which: string; onBack: () => void }) {
  const [tracks, setTracks] = useState<Track[] | null>(spTracks.get(which) ?? null);
  const [err, setErr] = useState<string | null>(null);
  const meta = which === 'liked' ? null : spLists?.find((p) => p.id === which);
  useEffect(() => {
    if (tracks) return;
    (which === 'liked' ? spotify.likedTracks() : spotify.playlistTracks(which))
      .then((t) => (spTracks.set(which, t), setTracks(t)))
      .catch((e) => setErr((e as Error).message));
  }, [which, tracks]);
  const title = which === 'liked' ? 'Liked on Spotify' : meta?.name ?? 'Spotify playlist';
  if (!tracks)
    return (
      <>
        <div className="lib-head">
          <button className="xs ghost" onClick={onBack} aria-label="Back to library">‹ Library</button>
        </div>
        {err ? <p className="sp-err">{err}</p> : <Empty>Loading from Spotify…</Empty>}
      </>
    );
  return (
    <TrackPage
      title={title}
      sub={`${tracks.length} songs · plays from YouTube Music`}
      tracks={tracks}
      onBack={onBack}
      liked={which === 'liked'}
      empty={which === 'liked' ? 'No liked songs on Spotify yet.' : 'Spotify only shares the songs of playlists you made or collaborate on.'}
    />
  );
}

function TrackPage({ title, sub, tracks, onBack, onRemove, liked, extra, empty }: { title: string; sub: string; tracks: Track[]; onBack: () => void; onRemove?: (t: Track) => void; liked?: boolean; extra?: ReactNode; empty?: string }) {
  return (
    <>
      <div className="lib-head">
        <button className="xs ghost" onClick={onBack} aria-label="Back to library">‹ Library</button>
      </div>
      <div className={`lib-hero ${liked ? 'liked' : ''}`}>
        <div className="grow">
          <h3>{title}</h3>
          <small>{sub}</small>
        </div>
        {tracks.length > 0 && (
          <>
            <button className="lib-shuffle" aria-label="Shuffle play" onClick={() => (music.setFlags({ shuffle: true }), music.setQueue(tracks, Math.floor(Math.random() * tracks.length)))}>⤨</button>
            <button className="lib-play" aria-label={`Play ${title}`} onClick={() => (music.setFlags({ shuffle: false }), music.setQueue(tracks))}><Icon.play /></button>
          </>
        )}
      </div>
      {extra}
      {tracks.length ? <SongList list={tracks} onRemove={onRemove} /> : <Empty>{empty ?? (liked ? 'Tap ♡ on a song to save it here.' : 'Search for songs and tap ＋ to add them here.')}</Empty>}
    </>
  );
}

function PlaylistPage({ p, onBack }: { p: Playlist; onBack: () => void }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(p.name);
  const extra = (
    <div className="row gap wrap lib-tools">
      {editing ? (
        <>
          <input className="grow" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (library.rename(p.id, name), setEditing(false))} autoFocus aria-label="Playlist name" />
          <button className="xs primary" onClick={() => (library.rename(p.id, name), setEditing(false))}>Save</button>
        </>
      ) : (
        <>
          <button className="xs ghost" onClick={() => setEditing(true)}>Rename</button>
          <button className="xs ghost danger-text" onClick={() => (library.deletePlaylist(p.id), toast(`Deleted ${p.name}`, 'info'), onBack())}>Delete playlist</button>
        </>
      )}
    </div>
  );
  return <TrackPage title={p.name} sub={`${p.tracks.length} song${p.tracks.length === 1 ? '' : 's'}`} tracks={p.tracks} onBack={onBack} onRemove={(t) => library.removeFrom(p.id, t.id)} extra={extra} />;
}

function RadioTab() {
  const m = useMusic();
  const [q, setQ] = useState('');
  const [genre, setGenre] = useState<string | null>(null);
  const [list, setList] = useState<Track[] | null>(null);
  const [busy, setBusy] = useState(false);
  const country = guessCountry();

  const load = async (opts: Parameters<typeof searchRadio>[0]) => {
    setBusy(true);
    try {
      setList(await searchRadio(opts));
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    void load({ country });
  }, []);

  return (
    <>
      {m.favorites.length > 0 && (
        <Section title="Saved stations">
          <StationList list={m.favorites} />
        </Section>
      )}
      <Section title={genre ? `${genre} stations` : q ? 'Search' : `Popular in ${country}`}>
        <div className="search">
          <input placeholder="Search stations…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (setGenre(null), load({ q }))} />
          <button onClick={() => (setGenre(null), load({ q }))} disabled={busy}>{busy ? '…' : 'Search'}</button>
        </div>
        <div className="genre-chips">
          {GENRES.map((g) => (
            <button key={g} className={`sb-chip ${genre === g ? 'on' : ''}`} onClick={() => (setGenre(g), load({ tag: g }))}>{g}</button>
          ))}
        </div>
        {list === null ? <Empty>Loading stations…</Empty> : list.length ? <StationList list={list} /> : <Empty>No stations found.</Empty>}
      </Section>
    </>
  );
}

function StationList({ list }: { list: Track[] }) {
  const m = useMusic();
  const cur = m.queue[m.index];
  return (
    <div className="station-list">
      {list.map((t) => (
        <button key={t.id} className={`station ${cur?.id === t.id ? 'on' : ''}`} onClick={() => music.setQueue([t])}>
          <span className="st-art">{t.art ? <img src={t.art} alt="" loading="lazy" onError={(e) => ((e.target as HTMLImageElement).style.display = 'none')} /> : '📻'}</span>
          <span className="grow">
            <b>{t.title}</b>
            <small>{[t.artist, t.meta].filter(Boolean).join(' · ')}</small>
          </span>
          {cur?.id === t.id && m.playing && <span className="eq"><i /><i /><i /></span>}
        </button>
      ))}
    </div>
  );
}

function FilesTab() {
  const input = useRef<HTMLInputElement>(null);
  const dir = useRef<HTMLInputElement>(null);
  const add = (files: FileList | null, replace: boolean) => {
    if (!files?.length) return;
    const tracks = tracksFromFiles(files);
    if (!tracks.length) return toast('No audio files found', 'error');
    if (replace) music.setQueue(tracks);
    else music.enqueue(tracks);
    toast(`${tracks.length} track${tracks.length > 1 ? 's' : ''} added`, 'success');
  };
  return (
    <Section title="Your music">
      <p className="muted small">Play MP3, M4A, FLAC, OGG, OPUS or WAV files from this device. Nothing is uploaded.</p>
      <div className="row gap wrap">
        <button className="primary grow" onClick={() => dir.current?.click()}>📁 Play a folder</button>
        <button className="grow" onClick={() => input.current?.click()}>➕ Add files</button>
      </div>
      <input ref={input} type="file" accept="audio/*,.mp3,.m4a,.flac,.ogg,.opus,.wav" multiple hidden onChange={(e) => (add(e.target.files, false), (e.target.value = ''))} />
      <input ref={dir} type="file" multiple hidden {...({ webkitdirectory: '' } as any)} onChange={(e) => (add(e.target.files, true), (e.target.value = ''))} />
    </Section>
  );
}

function QueueTab({ onBack }: { onBack: () => void }) {
  const m = useMusic();
  return (
    <>
      <div className="lib-head">
        <button className="xs ghost" onClick={onBack}>‹ Back</button>
        <h4 className="sub-head grow">Queue</h4>
      </div>
      {!m.queue.length ? (
        <Empty>The queue is empty.</Empty>
      ) : (
        <div className="station-list">
          {m.queue.map((t, i) => (
            <button key={t.id + i} className={`station ${i === m.index ? 'on' : ''}`} onClick={() => music.playAt(i)}>
              <span className="st-art">{i === m.index && m.playing ? <span className="eq"><i /><i /><i /></span> : i + 1}</span>
              <span className="grow">
                <b>{t.title}</b>
                <small>{t.artist ?? (t.kind === 'radio' ? 'Radio' : '')}</small>
              </span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
