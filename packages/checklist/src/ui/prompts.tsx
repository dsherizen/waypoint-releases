/**
 * The three moments that ask one short question:
 * - switching away from the Now item ("where did you leave off?"),
 * - pausing it (same question),
 * - parking an item as Waiting ("waiting on what?", and optionally when to
 *   check back).
 *
 * Every answer is optional; Enter submits, Escape cancels.
 */

import { useCallback, useId, useState, type ReactNode } from 'react';
import { markWaiting, pauseNow, startItem } from '../actions/checklist';
import {
  CHECK_BACK_PRESETS,
  checkBackAt,
  checkBackLabel,
  parseLocalDateTime,
  toLocalDateTimeValue,
  type CheckBackPreset,
} from '../domain/alerts';
import type { Board } from '../domain/board';
import { HOUR_MS } from '@shared/domain/time';
import { useChecklist } from './context';

export type Prompt =
  { kind: 'switch'; targetId: string } | { kind: 'pause' } | { kind: 'waiting'; itemId: string };

function findTitle(board: Board, id: string): string {
  const all = [
    ...(board.now === null ? [] : [board.now]),
    ...board.upNext,
    ...board.waiting,
    ...board.done,
  ];
  return all.find((entry) => entry.item.id === id)?.item.title ?? 'this item';
}

export function promptTitle(prompt: Prompt, board: Board): string {
  const current = board.now?.item.title ?? '';
  switch (prompt.kind) {
    case 'switch':
      return `Switching from “${current}”`;
    case 'pause':
      return `Pausing “${current}”`;
    case 'waiting':
      return `“${findTitle(board, prompt.itemId)}” is waiting`;
  }
}

/** Opens prompts only when there is something to ask; otherwise acts at once. */
export function usePromptFlow(): {
  prompt: Prompt | null;
  requestStart: (id: string) => void;
  requestPause: () => void;
  requestWaiting: (id: string) => void;
  close: () => void;
} {
  const { board, run } = useChecklist();
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const nowId = board.now?.item.id ?? null;

  const requestStart = useCallback(
    (id: string) => {
      if (nowId !== null && nowId !== id) setPrompt({ kind: 'switch', targetId: id });
      else void run('start the item', (s) => startItem(s, id));
    },
    [nowId, run],
  );
  const requestPause = useCallback(() => {
    if (nowId !== null) setPrompt({ kind: 'pause' });
  }, [nowId]);
  const requestWaiting = useCallback((id: string) => {
    setPrompt({ kind: 'waiting', itemId: id });
  }, []);
  const close = useCallback(() => {
    setPrompt(null);
  }, []);

  return { prompt, requestStart, requestPause, requestWaiting, close };
}

export function PromptForm({
  prompt,
  onDone,
  compact = false,
}: {
  prompt: Prompt;
  onDone: () => void;
  compact?: boolean;
}): ReactNode {
  const { board, run, services } = useChecklist();
  const leftOffId = useId();
  const waitingId = useId();
  const customId = useId();
  const now = board.now;
  const asksLeftOff = prompt.kind !== 'waiting' || (now !== null && now.item.id === prompt.itemId);
  const [leftOff, setLeftOff] = useState(now?.item.leftOff ?? '');
  const [waitingOn, setWaitingOn] = useState('');
  const [checkBack, setCheckBack] = useState<CheckBackPreset | 'none' | 'custom'>('none');
  const [openedAt] = useState(() => services.clock.now());
  const [custom, setCustom] = useState(() => toLocalDateTimeValue(openedAt + HOUR_MS));

  const checkAtMs = (): number | null => {
    if (checkBack === 'none') return null;
    if (checkBack === 'custom') return parseLocalDateTime(custom);
    return checkBackAt(checkBack, services.clock.now());
  };

  const submit = (): void => {
    onDone();
    switch (prompt.kind) {
      case 'switch':
        void run('switch items', (s) => startItem(s, prompt.targetId, leftOff));
        return;
      case 'pause':
        void run('pause', (s) => pauseNow(s, leftOff));
        return;
      case 'waiting':
        void run('mark it waiting', (s) =>
          markWaiting(s, prompt.itemId, waitingOn, asksLeftOff ? leftOff : undefined, checkAtMs()),
        );
        return;
    }
  };

  const action =
    prompt.kind === 'switch' ? 'Switch' : prompt.kind === 'pause' ? 'Pause' : 'Mark waiting';

  return (
    <form
      className={compact ? 'prompt prompt--compact' : 'prompt'}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          onDone();
        }
      }}
    >
      {prompt.kind === 'waiting' && (
        <div className="field">
          <label htmlFor={waitingId}>Waiting on</label>
          <input
            id={waitingId}
            autoFocus
            value={waitingOn}
            placeholder="A reply, a file, a person…"
            onChange={(event) => {
              setWaitingOn(event.target.value);
            }}
          />
        </div>
      )}
      {prompt.kind === 'waiting' && (
        <div className="field">
          <span className="field__label" id={`${customId}-label`}>
            Check back
          </span>
          <div className="segmented" role="radiogroup" aria-labelledby={`${customId}-label`}>
            {(['none', ...CHECK_BACK_PRESETS, 'custom'] as const).map((choice) => (
              <button
                key={choice}
                type="button"
                role="radio"
                aria-checked={checkBack === choice}
                className={checkBack === choice ? 'segmented__opt is-on' : 'segmented__opt'}
                onClick={() => {
                  setCheckBack(choice);
                }}
              >
                {choice === 'none'
                  ? 'No'
                  : choice === 'custom'
                    ? 'Custom'
                    : checkBackLabel(choice, openedAt)}
              </button>
            ))}
          </div>
          {checkBack === 'custom' && (
            <input
              id={customId}
              type="datetime-local"
              aria-label="Check back at"
              value={custom}
              onChange={(event) => {
                setCustom(event.target.value);
              }}
            />
          )}
        </div>
      )}
      {asksLeftOff && (
        <div className="field">
          <label htmlFor={leftOffId}>Where did you leave off?</label>
          <input
            id={leftOffId}
            autoFocus={prompt.kind !== 'waiting'}
            value={leftOff}
            placeholder="Optional. You'll see this when you come back."
            onChange={(event) => {
              setLeftOff(event.target.value);
            }}
          />
        </div>
      )}
      <div className="prompt__actions">
        <button type="button" className="btn btn--ghost" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="btn btn--primary">
          {action}
        </button>
      </div>
    </form>
  );
}
