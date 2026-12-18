/**
 * The always-on-top widget (a second window, label `task`).
 *
 * Collapsed, it shows only the Now item: its clock, steps, and Done / Waiting /
 * Pause. With nothing in Now it shows the next few items to pick from. Expanded,
 * it adds the whole list. It sizes its window to its content.
 */

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { describeError, reportFailure } from '@shared/platform/logger';
import { addItem, completeItem, stopWaiting } from '../actions/checklist';
import { isCheckDue } from '../domain/board';
import { formatClock, sessionMs } from '../domain/tracking';
import type { ChecklistServices } from '../services';
import {
  ChecklistProvider,
  loadChecklistData,
  useChecklist,
  type InitialChecklistData,
} from './context';
import { CheckBackCard } from './CheckBackCard';
import { BlockControls, LeftOffLine, PickList } from './NowPanel';
import { PromptForm, promptTitle, usePromptFlow } from './prompts';
import { SubItems } from './SubItems';

export const WIDGET_WIDTH = 360;
export const WIDGET_MAX_HEIGHT = 640;

/** Quick capture: the new item goes to the bottom of Up next; Now is untouched. */
function WidgetAdd(): ReactNode {
  const { run } = useChecklist();
  const [draft, setDraft] = useState('');
  return (
    <form
      className="widget__add"
      onSubmit={(event) => {
        event.preventDefault();
        const title = draft;
        if (title.trim() === '') return;
        setDraft('');
        void run('add the item', (s) => addItem(s, title));
      }}
    >
      <input
        value={draft}
        placeholder="+ Add an item"
        aria-label="Add an item"
        onChange={(event) => {
          setDraft(event.target.value);
        }}
      />
    </form>
  );
}

function WidgetBody(): ReactNode {
  const { board, run, nowMs, services, settings, saveSettings } = useChecklist();
  const flow = usePromptFlow();
  const root = useRef<HTMLDivElement>(null);
  const expanded = settings.widgetExpanded;
  const now = board.now;

  // Fit the window to the content.
  const lastHeight = useRef(0);
  useLayoutEffect(() => {
    const element = root.current;
    if (element === null) return;
    const fit = (): void => {
      const height = Math.min(WIDGET_MAX_HEIGHT, Math.ceil(element.scrollHeight));
      if (height === lastHeight.current || height === 0) return;
      lastHeight.current = height;
      void services.platform
        .resizeCurrentWindow({ width: WIDGET_WIDTH, height })
        .catch((error: unknown) => {
          reportFailure('resize the widget', error);
        });
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [services]);

  const running = now?.running ?? null;
  const stretch = running === null ? 0 : sessionMs(running, nowMs);
  const due = board.waiting.filter((entry) => isCheckDue(entry.item, nowMs));
  const first = due[0];

  return (
    <div className="widget" ref={root}>
      <header className="widget__head" data-tauri-drag-region>
        <span
          className={now === null ? 'dot' : 'dot dot--live'}
          aria-hidden="true"
          data-tauri-drag-region
        />
        <span className="widget__title" data-tauri-drag-region>
          {now === null ? 'Nothing in Now' : now.item.title}
        </span>
        {now !== null && (
          <span className="widget__clock mono" data-tauri-drag-region>
            {formatClock(stretch)}
          </span>
        )}
        <button
          type="button"
          className="icon-btn"
          aria-label={expanded ? 'Show less' : 'Show the whole list'}
          title={expanded ? 'Show less' : 'Show the whole list'}
          aria-expanded={expanded}
          onClick={() => {
            void saveSettings({ widgetExpanded: !expanded });
          }}
        >
          {expanded ? '▴' : '▾'}
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Open Waypoint"
          title="Open Waypoint"
          onClick={() => {
            void services.platform.focusMainWindow();
          }}
        >
          ⤢
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Hide the widget"
          title="Hide"
          onClick={() => {
            void services.platform.hideCurrentWindow();
          }}
        >
          –
        </button>
      </header>

      <div className="widget__body">
        {flow.prompt === null && first !== undefined && (
          <CheckBackCard entry={first} more={due.length - 1} onSwitch={flow.requestStart} />
        )}
        {flow.prompt !== null ? (
          <div className="widget__prompt">
            <p className="widget__prompt-title">{promptTitle(flow.prompt, board)}</p>
            <PromptForm prompt={flow.prompt} onDone={flow.close} compact />
          </div>
        ) : now !== null ? (
          <>
            <LeftOffLine entry={now} clearable={false} />
            <BlockControls entry={now} compact />
            <SubItems itemId={now.item.id} subItems={now.subItems} editable={false} />
            <div className="widget__actions">
              <button
                type="button"
                className="btn btn--primary btn--small"
                onClick={() => {
                  void run('mark it done', (s) => completeItem(s, now.item.id));
                }}
              >
                ✓ Done
              </button>
              <button
                type="button"
                className="btn btn--small"
                onClick={() => {
                  flow.requestWaiting(now.item.id);
                }}
              >
                Waiting…
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--small"
                onClick={flow.requestPause}
              >
                Pause
              </button>
            </div>
          </>
        ) : (
          <PickList board={board} onStart={flow.requestStart} />
        )}

        {flow.prompt === null && <WidgetAdd />}

        {expanded && flow.prompt === null && (
          <div className="widget__list">
            <p className="widget__section">Up next</p>
            {board.upNext.length === 0 ? (
              <p className="muted small">Nothing queued.</p>
            ) : (
              <ul className="mini-rows">
                {board.upNext.map((entry) => (
                  <li key={entry.item.id} className="mini-row">
                    <span className="mini-row__title">{entry.item.title}</span>
                    <button
                      type="button"
                      className="btn btn--small"
                      onClick={() => {
                        flow.requestStart(entry.item.id);
                      }}
                    >
                      {now === null ? 'Start' : 'Switch'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {board.waiting.length > 0 && (
              <>
                <p className="widget__section">Waiting</p>
                <ul className="mini-rows">
                  {board.waiting.map((entry) => (
                    <li key={entry.item.id} className="mini-row">
                      <span className="mini-row__title">
                        {isCheckDue(entry.item, nowMs) && (
                          <span className="due-tag">Check back</span>
                        )}{' '}
                        {entry.item.title}
                        {entry.item.waitingOn !== '' && (
                          <span className="mini-row__sub">on {entry.item.waitingOn}</span>
                        )}
                      </span>
                      <button
                        type="button"
                        className="btn btn--ghost btn--small"
                        onClick={() => {
                          void run('bring it back', (s) => stopWaiting(s, entry.item.id));
                        }}
                      >
                        Back
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

type Boot =
  | { phase: 'loading' }
  | { phase: 'failed'; message: string }
  | { phase: 'ready'; services: ChecklistServices; initial: InitialChecklistData };

export function Widget({ bootstrap }: { bootstrap: () => Promise<ChecklistServices> }): ReactNode {
  const [boot, setBoot] = useState<Boot>({ phase: 'loading' });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const services = await bootstrap();
        const initial = await loadChecklistData(services);
        if (!cancelled) setBoot({ phase: 'ready', services, initial });
      } catch (error) {
        reportFailure('start the widget', error);
        if (!cancelled) setBoot({ phase: 'failed', message: describeError(error) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [bootstrap]);

  if (boot.phase === 'loading')
    return <div className="widget widget--boot" data-tauri-drag-region />;
  if (boot.phase === 'failed') {
    return (
      <div className="widget widget--boot" data-tauri-drag-region>
        <p className="small">The widget could not open the database: {boot.message}</p>
      </div>
    );
  }
  return (
    <ChecklistProvider services={boot.services} initial={boot.initial}>
      <WidgetBody />
    </ChecklistProvider>
  );
}
