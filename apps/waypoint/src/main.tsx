import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { QuickAdd } from '@checklist/ui/QuickAdd';
import { Widget } from '@checklist/ui/Widget';
import { ErrorBoundary } from '@shared/ui/ErrorBoundary';
import { currentWindowLabel, QUICK_ADD_LABEL, TASK_WIDGET_LABEL } from '@shared/platform/env';
import { reportFailure } from '@shared/platform/logger';
import { App } from './App';
import { bootstrapWaypoint } from './services';
import '@shared/styles/app.css';

window.addEventListener('error', (event) => {
  reportFailure('an uncaught error', event.error);
});
window.addEventListener('unhandledrejection', (event) => {
  reportFailure('an unhandled rejection', event.reason);
});

const container = document.getElementById('root');
if (container === null) throw new Error('Root element is missing from index.html.');

// Every window loads this bundle; the label decides which root to mount.
const label = currentWindowLabel();
if (label === TASK_WIDGET_LABEL) document.body.classList.add('is-widget');
if (label === QUICK_ADD_LABEL) document.body.classList.add('is-quick');

function Root(): ReactNode {
  if (label === TASK_WIDGET_LABEL) return <Widget bootstrap={bootstrapWaypoint} />;
  if (label === QUICK_ADD_LABEL) return <QuickAdd bootstrap={bootstrapWaypoint} />;
  return <App />;
}

createRoot(container).render(
  <StrictMode>
    <ErrorBoundary>
      <Root />
    </ErrorBoundary>
  </StrictMode>,
);
