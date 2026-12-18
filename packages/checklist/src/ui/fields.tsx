/** Small edit-in-place fields that save when you leave them. */

import { useId, type ReactNode } from 'react';
import { renameItem, setLeftOff, setNotes } from '../actions/checklist';
import type { Item } from '../domain/types';
import { useChecklist } from './context';

/**
 * The item's title as an input. Keyed on the stored value, so a change from the
 * other window replaces what is shown; your own typing is saved on blur/Enter.
 */
export function TitleField({ item, className }: { item: Item; className?: string }): ReactNode {
  const { run } = useChecklist();
  return (
    <input
      key={item.title}
      className={`inline-edit ${className ?? ''}`}
      defaultValue={item.title}
      aria-label="Title"
      onBlur={(event) => {
        const title = event.target.value;
        if (title.trim() === '') event.target.value = item.title;
        else if (title !== item.title)
          void run('rename the item', (s) => renameItem(s, item.id, title));
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape') {
          event.currentTarget.value = item.title;
          event.currentTarget.blur();
        }
      }}
    />
  );
}

export function NotesField({ item }: { item: Item }): ReactNode {
  const { run } = useChecklist();
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>Notes</label>
      <textarea
        key={item.notes}
        id={id}
        rows={3}
        defaultValue={item.notes}
        placeholder="Links, details, anything you'd otherwise have to remember."
        onBlur={(event) => {
          const notes = event.target.value;
          if (notes !== item.notes) void run('save the notes', (s) => setNotes(s, item.id, notes));
        }}
      />
    </div>
  );
}

export function LeftOffField({ item }: { item: Item }): ReactNode {
  const { run } = useChecklist();
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>Where I left off</label>
      <input
        key={item.leftOff}
        id={id}
        defaultValue={item.leftOff}
        placeholder="Filled in when you switch away"
        onBlur={(event) => {
          const text = event.target.value;
          if (text !== item.leftOff) void run('save the note', (s) => setLeftOff(s, item.id, text));
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
      />
    </div>
  );
}
