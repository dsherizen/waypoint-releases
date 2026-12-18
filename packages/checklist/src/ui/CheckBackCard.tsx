/**
 * The card the widget shows when a waiting item's check-back time comes:
 * "Back to: X?". Switch to it, or pick when to be reminded again (or not at all).
 * It stays until one of those is chosen.
 */

import { useState, type ReactNode } from 'react';
import { HOUR_MS, MINUTE_MS } from '@shared/domain/time';
import { setCheckBack } from '../actions/checklist';
import {
  checkBackAt,
  checkBackLabel,
  parseLocalDateTime,
  toLocalDateTimeValue,
} from '../domain/alerts';
import type { ItemView } from '../domain/board';
import { useChecklist } from './context';

export function CheckBackCard({
  entry,
  more,
  onSwitch,
}: {
  entry: ItemView;
  /** How many other check-backs are also due. */
  more: number;
  onSwitch: (id: string) => void;
}): ReactNode {
  const { run, services, nowMs } = useChecklist();
  const [choosing, setChoosing] = useState(false);
  const [custom, setCustom] = useState<string | null>(null);
  const { item } = entry;

  const remind = (atMs: number | null): void => {
    setChoosing(false);
    setCustom(null);
    void run('set the reminder', (s) => setCheckBack(s, item.id, atMs));
  };

  const choices: Array<{ label: string; at: () => number }> = [
    { label: '15 min', at: () => services.clock.now() + 15 * MINUTE_MS },
    { label: '1 hour', at: () => checkBackAt('hour', services.clock.now()) },
    { label: checkBackLabel('three', nowMs), at: () => checkBackAt('three', services.clock.now()) },
    { label: 'Tomorrow 9am', at: () => checkBackAt('tomorrow', services.clock.now()) },
  ];

  return (
    <section className="check-card" aria-label="Check back">
      <p className="check-card__title">
        Back to: <strong>{item.title}</strong>?
      </p>
      <p className="muted small">
        {item.waitingOn === '' ? 'Its check-back time has come.' : `Waiting on ${item.waitingOn}.`}
        {more > 0 && ` ${more} more to check.`}
      </p>
      <div className="widget__actions">
        <button
          type="button"
          className="btn btn--primary btn--small"
          onClick={() => {
            onSwitch(item.id);
          }}
        >
          Switch to it
        </button>
        <button
          type="button"
          className="btn btn--small"
          aria-expanded={choosing}
          onClick={() => {
            setChoosing((value) => !value);
            setCustom(null);
          }}
        >
          Remind me…
        </button>
      </div>
      {choosing && (
        <div className="check-card__choices" role="group" aria-label="Remind me">
          {choices.map((choice) => (
            <button
              key={choice.label}
              type="button"
              className="btn btn--ghost btn--small"
              onClick={() => {
                remind(choice.at());
              }}
            >
              {choice.label}
            </button>
          ))}
          <button
            type="button"
            className="btn btn--ghost btn--small"
            onClick={() => {
              setCustom(toLocalDateTimeValue(services.clock.now() + HOUR_MS));
            }}
          >
            Custom
          </button>
          <button
            type="button"
            className="btn btn--ghost btn--small"
            onClick={() => {
              remind(null);
            }}
          >
            No more reminders
          </button>
          {custom !== null && (
            <form
              className="check-card__custom"
              onSubmit={(event) => {
                event.preventDefault();
                const at = parseLocalDateTime(custom);
                if (at !== null) remind(at);
              }}
            >
              <input
                type="datetime-local"
                aria-label="Remind me at"
                value={custom}
                onChange={(event) => {
                  setCustom(event.target.value);
                }}
              />
              <button type="submit" className="btn btn--small">
                Set
              </button>
            </form>
          )}
        </div>
      )}
    </section>
  );
}
