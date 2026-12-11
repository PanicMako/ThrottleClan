import { Component, type ReactNode } from 'react';
import { store } from '../lib/platform';

/** Last line of defence: a crash shows a friendly card with a way out instead of a blank screen. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('[convoy] crashed:', error);
  }

  private clearPlan = () => {
    // The planned route is the only state that is both saved and drawn on the map: start it fresh.
    void store.set('plan', {}).finally(() => location.reload());
  };

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="crash">
        <div className="crash-card">
          <div className="crash-emoji" aria-hidden>🛞</div>
          <h1>That was a pothole.</h1>
          <p>Something in Convoy broke. Your rides, photos and settings are safe.</p>
          <button className="cta" onClick={() => location.reload()}>Reload Convoy</button>
          <button className="cta ghosty" onClick={this.clearPlan}>Clear the planned route and reload</button>
          <details>
            <summary>What went wrong</summary>
            <code>{this.state.error.message}</code>
          </details>
        </div>
      </div>
    );
  }
}
