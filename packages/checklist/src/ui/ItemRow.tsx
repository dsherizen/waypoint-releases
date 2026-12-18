/** One row of Up next, Later, or Waiting, expandable into its details. */

import { useState, type ReactNode } from 'react';
import type { DragReorder } from '@shared/ui/useDragReorder';
import {
  backToUpNext,
  completeItem,
  deleteItem,
  moveToLater,
  stopWaiting,
} from '../actions/checklist';
import { formatCheckAt } from '../domain/alerts';
import { isCheckDue, subItemProgress, type ItemView } from '../domain/board';
import { formatSpent } from '../domain/tracking';
import { useChecklist } from './context';
import { LeftOffField, NotesField, TitleField } from './fields';
import { SubItems } from './SubItems';

export function ItemRow({
  entry,
  drag,
  hasNow,
  onStart,
  onWaiting,
}: {
  entry: ItemView;
  drag: DragReorder | null;
  hasNow: boolean;
  onStart: (id: string) => void;
  onWaiting: (id: string) => void;
}): ReactNode {
  const { run, services, nowMs } = useChecklist();
  const [open, setOpen] = useState(false);
  const { item } = entry;
  const waiting = item.status === 'waiting';
  const later = item.status === 'open' && item.later;
  const due = isCheckDue(item, nowMs);
  const progress = subItemProgress(entry.subItems);
  const edge = drag?.dropEdge(item.id) ?? null;

  const classes = [
    'row',
    open ? 'row--open' : '',
    due ? 'row--due' : '',
    drag?.isDragging(item.id) === true ? 'row--dragging' : '',
    edge === null ? '' : `row--drop-${edge}`,
  ].join(' ');

  const remove = async (): Promise<void> => {
    const sure = await services.platform.confirm({
      title: 'Delete item',
      message: `Delete “${item.title}” with its steps, notes and time? This cannot be undone.`,
      confirmLabel: 'Delete',
      cancelLabel: 'Keep',
      kind: 'warning',
    });
    if (sure) await run('delete the item', (s) => deleteItem(s, item.id));
  };

  return (
    <li className={classes} {...(drag?.rowProps(item.id) ?? {})}>
      <div className="row__main">
        {drag !== null && (
          <button
            type="button"
            className="row__handle"
            aria-label={`Move ${item.title}`}
            title="Drag to reorder (or use arrow keys)"
            {...drag.handleProps(item.id)}
          >
            ⋮⋮
          </button>
        )}
        <input
          type="checkbox"
          className="check"
          checked={false}
          aria-label={`Done: ${item.title}`}
          onChange={() => {
            void run('mark it done', (s) => completeItem(s, item.id));
          }}
        />
        <button
          type="button"
          className="row__title"
          aria-expanded={open}
          onClick={() => {
            setOpen((value) => !value);
          }}
        >
          <span className="row__text">{item.title}</span>
          {waiting && (
            <span className="row__sub">
              Waiting on {item.waitingOn === '' ? 'something' : item.waitingOn}
              {item.checkAt !== null &&
                !due &&
                ` · check back ${formatCheckAt(item.checkAt, nowMs)}`}
            </span>
          )}
          {!waiting && item.leftOff !== '' && (
            <span className="row__sub">Left off: {item.leftOff}</span>
          )}
        </button>
        {due && <span className="due-tag">Check back now</span>}
        <span className="row__meta mono">
          {progress !== null && <span title="Steps done">{progress}</span>}
          {entry.spentMs > 0 && <span title="Time spent">{formatSpent(entry.spentMs)}</span>}
        </span>
        {waiting && (
          <button
            type="button"
            className="btn btn--small btn--ghost"
            onClick={() => {
              void run('bring it back', (s) => stopWaiting(s, item.id));
            }}
          >
            Back to list
          </button>
        )}
        {later && (
          <button
            type="button"
            className="btn btn--small btn--ghost"
            onClick={() => {
              void run('bring it back', (s) => backToUpNext(s, item.id));
            }}
          >
            Back to Up next
          </button>
        )}
        <button
          type="button"
          className="btn btn--small"
          onClick={() => {
            onStart(item.id);
          }}
        >
          {hasNow ? 'Switch to' : 'Start'}
        </button>
      </div>
      {open && (
        <div className="row__detail">
          <TitleField item={item} className="row__edit-title" />
          <SubItems itemId={item.id} subItems={entry.subItems} />
          <NotesField item={item} />
          <LeftOffField item={item} />
          <div className="row__detail-actions">
            {!waiting && (
              <button
                type="button"
                className="btn btn--small"
                onClick={() => {
                  onWaiting(item.id);
                }}
              >
                Mark waiting…
              </button>
            )}
            {!waiting && !later && (
              <button
                type="button"
                className="btn btn--small"
                onClick={() => {
                  void run('move it to Later', (s) => moveToLater(s, item.id));
                }}
              >
                Move to Later
              </button>
            )}
            <button
              type="button"
              className="btn btn--small btn--danger"
              onClick={() => {
                void remove();
              }}
            >
              Delete
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
