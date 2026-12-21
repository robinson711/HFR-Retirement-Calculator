import { Component, type ReactNode } from 'react';
import { clearSaved } from './state';

/** Shows a way out instead of a blank page if something in the app fails, for example on damaged saved inputs. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="app" role="alert">
        <h1>Something went wrong</h1>
        <p>The estimator couldn&apos;t show this page. Reloading may fix it. If it doesn&apos;t, start over with the default inputs.</p>
        <button type="button" className="button secondary" onClick={() => window.location.reload()}>
          Reload
        </button>{' '}
        <button
          type="button"
          className="button"
          onClick={() => {
            clearSaved();
            window.location.reload();
          }}
        >
          Clear saved inputs and start over
        </button>
      </main>
    );
  }
}
