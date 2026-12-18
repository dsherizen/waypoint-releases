/**
 * The last line between a thrown render error and a blank window.
 *
 * Without this, an error thrown during render unmounts the whole tree and the
 * window goes white with nothing to read and nothing to press — which, from a
 * chair, is indistinguishable from a crash. The data layer is untouched by a
 * render failure (every write lands the moment it happens), so the honest
 * message is that nothing is lost and reloading is safe.
 *
 * A class component because error boundaries still have no hook equivalent.
 */

import { Component, type ErrorInfo, type ReactNode } from 'react';
import { describeError, reportFailure } from '../platform/logger';

interface ErrorBoundaryProps {
  children: ReactNode;
}

type ErrorBoundaryState = { failed: false } | { failed: true; message: string };

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { failed: true, message: describeError(error) };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    reportFailure('render the window', error);
    reportFailure('render the window (component stack)', new Error(info.componentStack ?? ''));
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="boot">
        <div className="boot__panel">
          <h1 className="boot__title">Something went wrong in this window</h1>
          <p className="muted">
            Your records are safe — everything is saved the moment it happens, so nothing typed
            before this was lost.
          </p>
          <p className="small muted">{this.state.message}</p>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => {
              window.location.reload();
            }}
          >
            Reload
          </button>
        </div>
      </div>
    );
  }
}
