// Home: hello, one search, vibe chips, and one big ride card to start from.
// Everything else the app does is one tap away in the quick row.
import { SlideButton } from '../components/SlideButton';
import { useApp, setState, updatePlan } from '../state/app';
import { useGroup, useMusic } from '../state/hooks';
import { startNavigation } from '../state/controller';
import { requestSearch } from '../components/SearchBar';
import { requestWhereTo } from '../components/Planner';
import { Icon } from '../components/Icon';
import { photo, heroFor } from '../components/Art';
import { fmtDist, fmtDuration } from '../lib/geo';
import { music } from '../lib/music';

type Vibe = 'twisty' | 'scenic' | 'quick' | 'loop';

export function HomeView() {
  const s = useApp((x) => x.settings);
  const plan = useApp((x) => x.plan);
  const nav = useApp((x) => x.nav);
  const g = useGroup();
  const rides = useApp((x) => x.rides.length);
  const m = useMusic();
  const route = plan.route;
  const first = plan.waypoints[0];
  const last = plan.waypoints[plan.waypoints.length - 1];
  const trip = plan.trip;
  const track = m.queue[m.index];
  const vibe: Vibe = plan.mode === 'loop' ? (plan.style === 'extra-curvy' ? 'scenic' : 'loop') : plan.style === 'fastest' ? 'quick' : 'twisty';

  const toMap = () => setState({ tab: nav ? 'ride' : 'plan' });
  const whereTo = () => (toMap(), nav ? requestSearch({ focus: true }) : requestWhereTo());
  const pickVibe = (v: Vibe) => {
    if (v === 'twisty') updatePlan({ style: 'curvy', mode: 'ab' });
    if (v === 'scenic') updatePlan({ style: 'extra-curvy', mode: 'loop' });
    if (v === 'quick') updatePlan({ style: 'fastest', mode: 'ab' });
    if (v === 'loop') updatePlan({ style: 'curvy', mode: 'loop' });
    setState({ tab: 'plan' });
    if (v === 'twisty' || v === 'quick') requestWhereTo();
  };
  const name = s.riderName.trim();
  const title = route ? plan.name || (route.roundTrip ? `${first?.label ?? 'Home'} loop` : `${first?.label ?? 'Start'} → ${last?.label ?? 'Finish'}`) : '';
  const today = new Date().toLocaleDateString([], { weekday: 'long' });

  return (
    <div className="home">
      <header className="home-head">
        <div>
          <h1>Hello{name ? `, ${name}` : ''}</h1>
          <span className="muted">{today} · welcome back to Convoy</span>
        </div>
        <button className="avatar ring" style={{ ['--c' as string]: s.color }} aria-label="Your profile and settings" onClick={() => setState({ tab: 'rides' })}>
          {(name || '?').slice(0, 1).toUpperCase()}
        </button>
      </header>

      <div className="home-search">
        <button className="search-pill" onClick={whereTo}>
          <Icon.search />
          <span>Search roads, towns, friends</span>
        </button>
        <button className="round inv" aria-label="Route options" onClick={() => setState({ tab: 'plan' })}>
          <Icon.sliders />
        </button>
      </div>

      <h3 className="h-sec">Select your next ride</h3>
      <div className="vibes" role="group" aria-label="Kind of ride">
        {(['twisty', 'scenic', 'quick', 'loop'] as Vibe[]).map((v) => (
          <button key={v} className={`vibe ${route && vibe === v ? 'on' : ''}`} onClick={() => pickVibe(v)}>
            {v[0].toUpperCase() + v.slice(1)}
          </button>
        ))}
      </div>

      {route && first && last ? (
        <div className="hero">
          <i className="hero-peek" style={{ backgroundImage: `url(${photo('hero-valley')})` }} />
          <button className="hero-card" onClick={toMap}>
            <img className="hero-art" src={heroFor(title)} alt="" />
            <span className="hero-tag">{trip && trip.days > 1 ? `${trip.days}-day trip` : route.roundTrip ? 'Round trip' : nav ? 'Riding now' : 'Next ride'}</span>
            <span className="hero-cap">
              <small>{trip ? `${trip.stops.filter((x) => x.kind !== 'start' && x.kind !== 'end').length} stops planned` : 'Ready when you are'}</small>
              <b>{title}</b>
              <span className="hero-meta">
                {fmtDist(route.distanceM, s.units)} · {fmtDuration(route.durationS)}
                {route.curvature ? ` · ${route.curvature.bends} bends` : ''}
              </span>
            </span>
          </button>
          {!nav ? (
            <SlideButton variant="glass" label="Slide to ride" onDone={() => startNavigation(route)} />
          ) : (
            <SlideButton variant="glass" label="Back to the map" onDone={toMap} />
          )}
        </div>
      ) : (
        <div className="hero">
          <i className="hero-peek" style={{ backgroundImage: `url(${photo('hero-valley')})` }} />
          <button className="hero-card" onClick={() => pickVibe('loop')}>
            <img className="hero-art" src={photo('hero-ghat')} alt="" />
            <span className="hero-tag">Your first ride</span>
            <span className="hero-cap">
              <small>We plan breaks, fuel, lunch and stays</small>
              <b>Find a twisty loop near you</b>
            </span>
          </button>
          <SlideButton variant="glass" label="Plan a ride" onDone={() => pickVibe('loop')} />
        </div>
      )}

      <h3 className="h-sec">Quick</h3>
      <div className="quick-row">
        <button className="qt" onClick={() => (setState({ tab: 'plan' }), requestSearch({ nearby: 'fuel' }))}>
          <i className="t-a"><Icon.fuel /></i>
          <b>Fuel</b>
          <span>nearby</span>
        </button>
        <button className="qt" onClick={() => setState({ tab: 'group' })}>
          <i className="t-b"><Icon.crew /></i>
          <b>{g.room ? g.room.code : 'Crew'}</b>
          <span>{g.room ? `${g.room.members.filter((x) => x.online).length} online` : 'ride together'}</span>
        </button>
        <button className="qt" onClick={() => (setState({ tab: 'plan' }), requestSearch({ nearby: 'food' }))}>
          <i className="t-c"><Icon.food /></i>
          <b>Food</b>
          <span>best rated</span>
        </button>
        <button className="qt" onClick={() => setState({ tab: 'rides' })}>
          <i className="t-d"><Icon.history /></i>
          <b>My rides</b>
          <span>{rides} saved</span>
        </button>
      </div>

      {track && (
        <div className="mini-player">
          <span className="art">{track.art ? <img src={track.art} alt="" /> : <Icon.music />}</span>
          <span className="grow">
            <b>{track.title}</b>
            <small>{track.artist ?? ''}</small>
          </span>
          <button className="round acc" aria-label={m.playing ? 'Pause' : 'Play'} onClick={() => music.toggle()}>
            {m.playing ? <Icon.pause /> : <Icon.play />}
          </button>
        </div>
      )}
    </div>
  );
}
