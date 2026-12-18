/** The main window's page: Now, the add bar, Up next, Later, Waiting, and Done. */

import { useRef, useState, type ReactNode } from 'react';
import { Modal } from '@shared/ui/Modal';
import { useDragReorder } from '@shared/ui/useDragReorder';
import { addItem, clearDone, deleteItem, moveItem, reopenItem } from '../actions/checklist';
import { formatSpent } from '../domain/tracking';
import { useChecklist } from './context';
import { ItemRow } from './ItemRow';
import { NowPanel } from './NowPanel';
import { PromptForm, promptTitle, usePromptFlow } from './prompts';

function AddBar(): ReactNode {
  const { run } = useChecklist();
  const [draft, setDraft] = useState('');
  const input = useRef<HTMLInputElement>(null);
  return (
    <form
      className="add"
      onSubmit={(event) => {
        event.preventDefault();
        const title = draft;
        if (title.trim() === '') return;
        setDraft('');
        void run('add the item', (s) => addItem(s, title));
        input.current?.focus();
      }}
    >
      <input
        ref={input}
        className="add__input"
        value={draft}
        placeholder="Add something you're working on, then press Enter"
        aria-label="Add an item"
        onChange={(event) => {
          setDraft(event.target.value);
        }}
      />
      <button type="submit" className="btn" disabled={draft.trim() === ''}>
        Add
      </button>
    </form>
  );
}

export function ChecklistView(): ReactNode {
  const { board, run, services } = useChecklist();
  const flow = usePromptFlow();
  const [showDone, setShowDone] = useState(false);
  const [showLater, setShowLater] = useState(false);
  const hasNow = board.now !== null;

  const upNextIds = board.upNext.map((entry) => entry.item.id);
  const waitingIds = board.waiting.map((entry) => entry.item.id);
  const laterIds = board.later.map((entry) => entry.item.id);
  const laterDrag = useDragReorder(laterIds, (id, to) => {
    void run('reorder', (s) => moveItem(s, laterIds, id, to));
  });
  const upNextDrag = useDragReorder(upNextIds, (id, to) => {
    void run('reorder', (s) => moveItem(s, upNextIds, id, to));
  });
  const waitingDrag = useDragReorder(waitingIds, (id, to) => {
    void run('reorder', (s) => moveItem(s, waitingIds, id, to));
  });

  const clearAllDone = async (): Promise<void> => {
    const sure = await services.platform.confirm({
      title: 'Clear done',
      message: `Remove ${board.done.length} done ${board.done.length === 1 ? 'item' : 'items'} for good? Backups still have them.`,
      confirmLabel: 'Clear',
      cancelLabel: 'Keep',
      kind: 'warning',
    });
    if (sure) await run('clear done items', clearDone);
  };

  return (
    <div className="board">
      <NowPanel
        onStart={flow.requestStart}
        onPause={flow.requestPause}
        onWaiting={flow.requestWaiting}
      />

      <AddBar />

      <section className="section" aria-label="Up next">
        <h2 className="section__title">
          Up next <span className="count">{board.upNext.length}</span>
        </h2>
        {board.upNext.length === 0 ? (
          <p className="muted small">Nothing queued.</p>
        ) : (
          <ul className="rows" ref={upNextDrag.listRef}>
            {board.upNext.map((entry) => (
              <ItemRow
                key={entry.item.id}
                entry={entry}
                drag={upNextDrag}
                hasNow={hasNow}
                onStart={flow.requestStart}
                onWaiting={flow.requestWaiting}
              />
            ))}
          </ul>
        )}
      </section>

      {board.later.length > 0 && (
        <section className="section" aria-label="Later">
          <div className="section__head">
            <button
              type="button"
              className="section__title section__toggle"
              aria-expanded={showLater}
              onClick={() => {
                setShowLater((value) => !value);
              }}
            >
              {showLater ? '▾' : '▸'} Later <span className="count">{board.later.length}</span>
            </button>
          </div>
          {showLater && (
            <ul className="rows" ref={laterDrag.listRef}>
              {board.later.map((entry) => (
                <ItemRow
                  key={entry.item.id}
                  entry={entry}
                  drag={laterDrag}
                  hasNow={hasNow}
                  onStart={flow.requestStart}
                  onWaiting={flow.requestWaiting}
                />
              ))}
            </ul>
          )}
        </section>
      )}

      {board.waiting.length > 0 && (
        <section className="section" aria-label="Waiting">
          <h2 className="section__title">
            Waiting <span className="count">{board.waiting.length}</span>
          </h2>
          <ul className="rows" ref={waitingDrag.listRef}>
            {board.waiting.map((entry) => (
              <ItemRow
                key={entry.item.id}
                entry={entry}
                drag={waitingDrag}
                hasNow={hasNow}
                onStart={flow.requestStart}
                onWaiting={flow.requestWaiting}
              />
            ))}
          </ul>
        </section>
      )}

      {board.done.length > 0 && (
        <section className="section" aria-label="Done">
          <div className="section__head">
            <button
              type="button"
              className="section__title section__toggle"
              aria-expanded={showDone}
              onClick={() => {
                setShowDone((value) => !value);
              }}
            >
              {showDone ? '▾' : '▸'} Done <span className="count">{board.done.length}</span>
            </button>
            {showDone && (
              <button
                type="button"
                className="btn btn--ghost btn--small"
                onClick={() => {
                  void clearAllDone();
                }}
              >
                Clear done
              </button>
            )}
          </div>
          {showDone && (
            <ul className="rows">
              {board.done.map((entry) => (
                <li key={entry.item.id} className="row row--done">
                  <div className="row__main">
                    <input
                      type="checkbox"
                      className="check"
                      checked
                      aria-label={`Not done: ${entry.item.title}`}
                      onChange={() => {
                        void run('reopen the item', (s) => reopenItem(s, entry.item.id));
                      }}
                    />
                    <span className="row__text row__text--done">{entry.item.title}</span>
                    <span className="row__meta mono">
                      {entry.spentMs > 0 && formatSpent(entry.spentMs)}
                    </span>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Delete ${entry.item.title}`}
                      title="Delete"
                      onClick={() => {
                        void run('delete the item', (s) => deleteItem(s, entry.item.id));
                      }}
                    >
                      ×
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {flow.prompt !== null && (
        <Modal title={promptTitle(flow.prompt, board)} onClose={flow.close}>
          <PromptForm prompt={flow.prompt} onDone={flow.close} />
        </Modal>
      )}
    </div>
  );
}
