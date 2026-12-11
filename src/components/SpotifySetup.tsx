// One-time "Connect Spotify" setup, used in Music → Library and in Settings.
// Spotify needs each rider's own (free) developer app; this walks through it.
import { useState } from 'react';
import { spotify, useSpotify, redirectUri } from '../lib/spotify';
import { updateSettings, toast } from '../state/app';
import { openExternal } from '../lib/platform';

export function SpotifySetup({ compact }: { compact?: boolean }) {
  const sp = useSpotify();
  const [id, setId] = useState(sp.clientId);
  const [open, setOpen] = useState(!compact);
  const uri = redirectUri();

  if (sp.user)
    return (
      <div className="sp-user">
        {sp.user.image ? <img src={sp.user.image} alt="" /> : <span className="sp-dot" aria-hidden>♫</span>}
        <div className="grow">
          <b>{sp.user.name}</b>
          <small>Spotify connected{sp.user.premium ? ' · Premium' : ''}</small>
        </div>
        <button className="xs ghost" onClick={() => void spotify.disconnect().then(() => toast('Spotify disconnected'))}>
          Disconnect
        </button>
      </div>
    );

  const save = (v: string) => {
    const clean = v.trim();
    setId(clean);
    spotify.setClientId(clean);
    updateSettings({ spotifyClientId: clean });
  };
  const copy = () => void navigator.clipboard?.writeText(uri).then(() => toast('Copied', 'success'), () => {});

  return (
    <div className="sp-setup">
      <div className="sp-head">
        <span className="sp-logo" aria-hidden>♫</span>
        <div className="grow">
          <b>Bring your Spotify</b>
          <small>Your playlists and liked songs, played through YouTube Music.</small>
        </div>
      </div>
      {sp.error && <p className="sp-err">{sp.error}</p>}
      {sp.clientId && !open ? (
        <div className="row gap">
          <button className="primary grow" disabled={sp.connecting} onClick={() => void spotify.connect()}>
            {sp.connecting ? 'Connecting…' : 'Connect Spotify'}
          </button>
          <button className="ghost" onClick={() => setOpen(true)}>Setup</button>
        </div>
      ) : !open ? (
        <button className="primary" onClick={() => setOpen(true)}>Set up (2 minutes)</button>
      ) : (
        <>
        <ol className="sp-steps">
          <li>
            Open the{' '}
            <button className="link" onClick={() => openExternal('https://developer.spotify.com/dashboard')}>
              Spotify developer dashboard
            </button>{' '}
            and create an app. Tick <b>Web API</b>. Spotify needs the account that owns the app to have Premium.
          </li>
          <li>
            Add this <b>Redirect URI</b> exactly:
            <span className="sp-uri">
              <code>{uri}</code>
              <button className="xs ghost" onClick={copy}>Copy</button>
            </span>
          </li>
          <li>
            Under <b>User Management</b>, add the Spotify email of each friend who will connect (up to 5).
          </li>
          <li>
            Paste the app's <b>Client ID</b>:
            <input value={id} placeholder="Client ID" spellCheck={false} autoCapitalize="off" onChange={(e) => save(e.target.value)} aria-label="Spotify Client ID" />
          </li>
        </ol>
          <button className="primary" disabled={!/^[0-9a-f]{32}$/i.test(id) || sp.connecting} onClick={() => void spotify.connect()}>
            {sp.connecting ? 'Connecting…' : 'Connect Spotify'}
          </button>
        </>
      )}
    </div>
  );
}
