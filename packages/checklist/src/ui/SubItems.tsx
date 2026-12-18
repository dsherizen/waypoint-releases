/** An item's sub-steps: tick, rename, remove, add. */

import { useState, type ReactNode } from 'react';
import { addSubItem, deleteSubItem, renameSubItem, toggleSubItem } from '../actions/checklist';
import type { SubItem } from '../domain/types';
import { useChecklist } from './context';

export function SubItems({
  itemId,
  subItems,
  editable = true,
}: {
  itemId: string;
  subItems: readonly SubItem[];
  editable?: boolean;
}): ReactNode {
  const { run } = useChecklist();
  const [draft, setDraft] = useState('');

  return (
    <div className="subs">
      {subItems.length > 0 && (
        <ul className="subs__list">
          {subItems.map((sub) => (
            <li key={sub.id} className={sub.done ? 'sub sub--done' : 'sub'}>
              <input
                type="checkbox"
                className="check check--small"
                checked={sub.done}
                aria-label={`Done: ${sub.title}`}
                onChange={(event) => {
                  const done = event.target.checked;
                  void run('tick the step', (s) => toggleSubItem(s, sub.id, done));
                }}
              />
              {editable ? (
                <input
                  className="sub__title inline-edit"
                  defaultValue={sub.title}
                  aria-label="Step"
                  onBlur={(event) => {
                    const title = event.target.value;
                    if (title.trim() !== '' && title !== sub.title) {
                      void run('rename the step', (s) => renameSubItem(s, sub.id, title));
                    } else event.target.value = sub.title;
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.currentTarget.blur();
                  }}
                />
              ) : (
                <span className="sub__title">{sub.title}</span>
              )}
              {editable && (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Remove step: ${sub.title}`}
                  title="Remove step"
                  onClick={() => {
                    void run('remove the step', (s) => deleteSubItem(s, sub.id));
                  }}
                >
                  ×
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <form
        className="subs__add"
        onSubmit={(event) => {
          event.preventDefault();
          const title = draft;
          if (title.trim() === '') return;
          setDraft('');
          void run('add the step', (s) => addSubItem(s, itemId, title));
        }}
      >
        <input
          value={draft}
          placeholder="+ Add a step"
          aria-label="Add a step"
          onChange={(event) => {
            setDraft(event.target.value);
          }}
        />
      </form>
    </div>
  );
}
