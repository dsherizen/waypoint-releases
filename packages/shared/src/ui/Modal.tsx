import { useCallback, useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';

interface ModalProps {
  title: string;
  description?: string | undefined;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode | undefined;
  wide?: boolean | undefined;
}

/**
 * A focus-trapped dialog.
 *
 * Escape closes it, focus moves inside on open and returns to the trigger on
 * close, and Tab cycles within the dialog. Every capture flow uses this, so
 * keyboard-only operation works throughout.
 */
export function Modal({
  title,
  description,
  onClose,
  children,
  footer,
  wide = false,
}: ModalProps): ReactNode {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  const focusables = useCallback((): HTMLElement[] => {
    const panel = panelRef.current;
    if (panel === null) return [];
    return Array.from(
      panel.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    );
  }, []);

  /*
   * Focus moves in on open and back to the trigger on close. This effect must run
   * exactly once: callers pass `onClose` as an inline arrow, so including it in
   * the dependency list would re-run this on every keystroke and drag focus back
   * to the first field mid-sentence.
   */
  useEffect(() => {
    const previouslyFocused = document.activeElement;

    // Prefer the first text input so a capture form is typeable immediately.
    const candidates = focusables();
    const firstInput = candidates.find(
      (element) => element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement,
    );
    (firstInput ?? candidates[0] ?? panelRef.current)?.focus();

    return () => {
      if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus();
    };
  }, [focusables]);

  // Escape closes; Tab cycles within the dialog.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;

      const items = focusables();
      const first = items[0];
      const last = items[items.length - 1];
      if (first === undefined || last === undefined) return;

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [focusables, onClose]);

  return (
    <div
      className="overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className={wide ? 'modal modal--wide' : 'modal'}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description === undefined ? undefined : descriptionId}
        tabIndex={-1}
      >
        <div className="modal__head">
          <h2 className="modal__title" id={titleId}>
            {title}
          </h2>
          {description !== undefined && (
            <p className="muted small" id={descriptionId}>
              {description}
            </p>
          )}
        </div>
        {children}
        {footer !== undefined && <div className="modal__foot">{footer}</div>}
      </div>
    </div>
  );
}
