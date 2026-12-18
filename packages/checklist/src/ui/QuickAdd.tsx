/**
 * The quick-add box (a third window, label `quick`), opened from any app by the
 * global shortcut. Enter adds the item to the bottom of Up next and closes it;
 * Now is untouched. Escape, or clicking away, closes it without adding.
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { ThemePreference } from '@shared/domain/theme';
import { describeError, reportFailure } from '@shared/platform/logger';
import { useAppliedTheme } from '@shared/ui/useAppliedTheme';
import { addItem } from '../actions/checklist';
import type { ChecklistServices } from '../services';

function QuickAddBox({
  services,
  theme,
}: {
  services: ChecklistServices;
  theme: ThemePreference;
}): ReactNode {
  useAppliedTheme(theme);
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const close = useCallback(() => {
    setDraft('');
    setProblem(null);
    void services.platform.hideCurrentWindow().catch((error: unknown) => {
      reportFailure('hide the quick-add box', error);
    });
  }, [services]);

  // The window is reused: each time it comes forward, start empty and focused.
  useEffect(() => {
    const onFocus = (): void => {
      input.current?.focus();
    };
    const onBlur = (): void => {
      close();
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
    };
  }, [close]);

  const submit = async (): Promise<void> => {
    if (draft.trim() === '') {
      close();
      return;
    }
    try {
      await addItem(services, draft);
      await services.platform.announceDataChanged();
      close();
    } catch (error) {
      reportFailure('add the item', error);
      setProblem(`Could not add it: ${describeError(error)}`);
    }
  };

  return (
    <form
      className="quick"
      data-tauri-drag-region
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          close();
        }
      }}
    >
      <input
        ref={input}
        className="quick__input"
        autoFocus
        value={draft}
        placeholder="Add to Up next, then press Enter"
        aria-label="Quick add"
        onChange={(event) => {
          setDraft(event.target.value);
        }}
      />
      {problem !== null && (
        <p className="small" role="alert">
          {problem}
        </p>
      )}
    </form>
  );
}

type Boot =
  | { phase: 'loading' }
  | { phase: 'failed'; message: string }
  | { phase: 'ready'; services: ChecklistServices; theme: ThemePreference };

export function QuickAdd({
  bootstrap,
}: {
  bootstrap: () => Promise<ChecklistServices>;
}): ReactNode {
  const [boot, setBoot] = useState<Boot>({ phase: 'loading' });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const services = await bootstrap();
      const { theme } = await services.repositories.settings.load();
      return { services, theme };
    })()
      .then(({ services, theme }) => {
        if (!cancelled) setBoot({ phase: 'ready', services, theme });
      })
      .catch((error: unknown) => {
        reportFailure('start the quick-add box', error);
        if (!cancelled) setBoot({ phase: 'failed', message: describeError(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [bootstrap]);

  if (boot.phase === 'loading') return <div className="quick" />;
  if (boot.phase === 'failed') {
    return (
      <div className="quick">
        <p className="small">Quick add could not open the database: {boot.message}</p>
      </div>
    );
  }
  return <QuickAddBox services={boot.services} theme={boot.theme} />;
}
