/**
 * The top of the main window: the one thing you are on, its clock, its steps,
 * and the three ways out (Done, Waiting, Pause). With nothing in Now it offers
 * the next few items to pick from — "While you wait" when something is parked.
 */

import { useState, type ReactNode } from 'react';
import { BLOCK_CHOICES, completeItem, setBlock, setLeftOff } from '../actions/checklist';
import { subItemProgress, type Board, type ItemView } from '../domain/board';
import { blockRemainingMs, formatClock, formatSpent, sessionMs } from '../domain/tracking';
import { useChecklist } from './context';
import { NotesField, TitleField } from './fields';
import { SubItems } from './SubItems';

export function BlockControls({
  entry,
  compact = false,
}: {
  entry: ItemView;
  compact?: boolean;
}): ReactNode {
  const { run, nowMs } = useChecklist();
  const session = entry.running;
  if (session === null) return null;
  const remaining = blockRemainingMs(session, nowMs);

  if (remaining !== null) {
    const over = remaining <= 0;
    return (
      <div className={over ? 'block block--over' : 'block'} role="status">
        <span className="mono">{over ? 'Block over' : `${formatClock(remaining)} left`}</span>
        <button
          type="button"
          className="btn btn--ghost btn--small"
          onClick={() => {
            void run('clear the timebox', (s) => setBlock(s, null));
          }}
        >
          {over ? 'Dismiss' : 'Clear'}
        </button>
      </div>
    );
  }

  return (
    <div className="block" aria-label="Timebox">
      {!compact && <span className="muted small">Timebox</span>}
      {BLOCK_CHOICES.map((minutes) => (
        <button
          key={minutes}
          type="button"
          className="btn btn--ghost btn--small"
          onClick={() => {
            void run('set a timebox', (s) => setBlock(s, minutes));
          }}
        >
          {minutes}m
        </button>
      ))}
    </div>
  );
}

export function LeftOffLine({
  entry,
  clearable = true,
}: {
  entry: ItemView;
  clearable?: boolean;
}): ReactNode {
  const { run } = useChecklist();
  if (entry.item.leftOff === '') return null;
  return (
    <p className="left-off">
      <span className="left-off__label">Left off:</span> {entry.item.leftOff}
      {clearable && (
        <button
          type="button"
          className="icon-btn"
          aria-label="Clear the left-off note"
          title="Clear"
          onClick={() => {
            void run('clear the note', (s) => setLeftOff(s, entry.item.id, ''));
          }}
        >
          ×
        </button>
      )}
    </p>
  );
}

export function PickList({
  board,
  onStart,
}: {
  board: Board;
  onStart: (id: string) => void;
}): ReactNode {
  const heading =
    board.waiting.length > 0
      ? `While you wait on ${board.waiting.length === 1 ? 'one thing' : `${board.waiting.length} things`}, pick one:`
      : 'Pick one to start:';
  if (board.whileYouWait.length === 0) {
    return (
      <p className="muted">
        {board.waiting.length > 0
          ? 'Everything left is waiting on something else. Add something, or take a break.'
          : 'Add what you are working on below.'}
      </p>
    );
  }
  return (
    <div className="pick">
      <p className="pick__heading">{heading}</p>
      <ul className="pick__list">
        {board.whileYouWait.map((entry) => (
          <li key={entry.item.id} className="pick__row">
            <span className="pick__title">{entry.item.title}</span>
            {entry.item.leftOff !== '' && (
              <span className="pick__meta muted small">Left off: {entry.item.leftOff}</span>
            )}
            <button
              type="button"
              className="btn btn--small"
              onClick={() => {
                onStart(entry.item.id);
              }}
            >
              Start
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function NowPanel({
  onStart,
  onPause,
  onWaiting,
}: {
  onStart: (id: string) => void;
  onPause: () => void;
  onWaiting: (id: string) => void;
}): ReactNode {
  const { board, run, nowMs } = useChecklist();
  const [showNotes, setShowNotes] = useState(false);
  const entry = board.now;

  if (entry === null) {
    return (
      <section className="now now--empty" aria-label="Now">
        <p className="eyebrow">Now</p>
        <h2 className="now__empty-title">Nothing in Now</h2>
        <PickList board={board} onStart={onStart} />
      </section>
    );
  }

  const { item } = entry;
  const stretch = entry.running === null ? 0 : sessionMs(entry.running, nowMs);
  const progress = subItemProgress(entry.subItems);

  return (
    <section className="now" aria-label="Now">
      <div className="now__head">
        <p className="eyebrow">Now</p>
        <p className="now__clock mono" aria-label="Time on this stretch">
          {formatClock(stretch)}
        </p>
      </div>
      <TitleField item={item} className="now__title" />
      <p className="now__meta muted small mono">
        Total {formatSpent(entry.spentMs)}
        {progress !== null && ` · ${progress} steps`}
      </p>
      <LeftOffLine entry={entry} />
      <BlockControls entry={entry} />
      <SubItems itemId={item.id} subItems={entry.subItems} />
      {showNotes || item.notes !== '' ? (
        <NotesField item={item} />
      ) : (
        <button
          type="button"
          className="link-btn"
          onClick={() => {
            setShowNotes(true);
          }}
        >
          + Notes
        </button>
      )}
      <div className="now__actions">
        <button
          type="button"
          className="btn btn--primary"
          onClick={() => {
            void run('mark it done', (s) => completeItem(s, item.id));
          }}
        >
          ✓ Done
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            onWaiting(item.id);
          }}
        >
          Waiting…
        </button>
        <button type="button" className="btn btn--ghost" onClick={onPause}>
          Pause
        </button>
      </div>
    </section>
  );
}
