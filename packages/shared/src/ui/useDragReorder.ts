/**
 * List reordering by dragging a handle, shared by the two stack views.
 *
 * Pointer events, no library, and deliberately not native HTML5 drag and drop,
 * which this replaced (2026-12-06, the user's ask to "easily scroll through
 * tasks, even if they're very long" and "easily drag them around"). The native
 * version was written for five to ten rows and failed past that: the wheel is
 * dead during a native drag, so a row could not be carried further than the
 * viewport showed; it tracked rows by index, so a poll that added a row
 * mid-drag moved the wrong task; and its seam was always drawn above the target
 * even when the row was about to land below it.
 *
 * So:
 *   - rows are tracked by id, never by index;
 *   - the drop lands in a *slot* between rows, and the seam is drawn on the
 *     edge the row will actually arrive at;
 *   - holding the pointer near either edge of the scrolling ancestor scrolls
 *     it, and the wheel keeps working throughout;
 *   - the handle is a real button, so ↑ ↓ Home End reorder without a pointer.
 *
 * The hook owns "which row, which slot"; the caller owns what a move means (it
 * writes the new order and re-renders from the record).
 */

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';

/** The vertical extent of one row, as `getBoundingClientRect` reports it. */
export interface RowSpan {
  top: number;
  bottom: number;
}

/**
 * The slot a pointer at `y` is over: `0` is above the first row, `rows.length`
 * is below the last. A row's own midpoint is the boundary, so the upper half of
 * a row means "before it" and the lower half "after it".
 */
export function slotAt(rows: readonly RowSpan[], y: number): number {
  for (const [index, row] of rows.entries()) {
    if (y < (row.top + row.bottom) / 2) return index;
  }
  return rows.length;
}

/**
 * The index a row ends at when it leaves `from` and lands in `slot`. Slots are
 * counted with the row still in place, so every slot below it shifts up by one
 * once it is lifted out.
 */
export function indexAfterDrop(from: number, slot: number): number {
  return slot > from ? slot - 1 : slot;
}

/** How close to an edge, in pixels, the pointer must be before the list scrolls. */
const EDGE_ZONE = 36;

/** The fastest the list scrolls, in pixels per frame, with the pointer at the edge. */
const MAX_SCROLL_STEP = 14;

/**
 * Pixels to scroll this frame for a pointer at `y` inside a viewport spanning
 * `top`..`bottom`: negative near the top, positive near the bottom, zero in
 * between. The speed ramps with depth into the zone, so a nudge creeps and a
 * pointer pinned to the edge moves a long stack quickly.
 */
export function edgeScrollStep(y: number, top: number, bottom: number): number {
  const height = bottom - top;
  if (height <= 0) return 0;
  // A short viewport must keep a calm middle, or it would always be scrolling.
  const zone = Math.min(EDGE_ZONE, height / 3);
  const intoTop = top + zone - y;
  if (intoTop > 0) return -Math.ceil((Math.min(zone, intoTop) / zone) * MAX_SCROLL_STEP);
  const intoBottom = y - (bottom - zone);
  if (intoBottom > 0) return Math.ceil((Math.min(zone, intoBottom) / zone) * MAX_SCROLL_STEP);
  return 0;
}

export interface DragRowProps {
  'data-reorder-row': string;
}

export interface DragHandleProps {
  'data-reorder-handle': string;
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLElement>) => void;
  onPointerUp: (event: PointerEvent<HTMLElement>) => void;
  onPointerCancel: () => void;
  onLostPointerCapture: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
}

export interface DragReorder {
  /** Ref for the element whose children are the rows. */
  listRef: (element: HTMLElement | null) => void;
  /** Props to spread onto the row for `id`. */
  rowProps(id: string): DragRowProps;
  /** Props to spread onto the handle (a button) inside the row for `id`. */
  handleProps(id: string): DragHandleProps;
  /** True for the row being dragged — style it as lifted. */
  isDragging(id: string): boolean;
  /** Which edge of this row the dragged row would land on, if either. */
  dropEdge(id: string): 'before' | 'after' | null;
}

/**
 * The nearest ancestor that actually scrolls, the list itself included; the
 * page's own scroller when nothing nearer does.
 */
function scrollerOf(list: HTMLElement): Element | null {
  for (let element: HTMLElement | null = list; element !== null; element = element.parentElement) {
    const overflow = getComputedStyle(element).overflowY;
    if (
      (overflow === 'auto' || overflow === 'scroll') &&
      element.scrollHeight > element.clientHeight
    ) {
      return element;
    }
  }
  return document.scrollingElement;
}

/**
 * Pointer capture, feature-checked: it keeps the drag arriving at the handle
 * after the pointer has left it, which is the whole drag. jsdom implements
 * neither method.
 */
function holdPointer(element: Element, pointerId: number, hold: boolean): void {
  try {
    if (hold) {
      if (typeof element.setPointerCapture === 'function') element.setPointerCapture(pointerId);
    } else if (typeof element.releasePointerCapture === 'function') {
      element.releasePointerCapture(pointerId);
    }
  } catch {
    // A pointer that is already gone cannot be captured or released.
  }
}

/**
 * @param ids     The rows' ids in render order — the list a move is applied to.
 * @param onPlace Called with the moved row's id and the index it should end at.
 */
export function useDragReorder(
  ids: readonly string[],
  onPlace: (id: string, toIndex: number) => void,
): DragReorder {
  const [drag, setDrag] = useState<{ id: string; slot: number | null } | null>(null);
  const list = useRef<HTMLElement | null>(null);
  /** The drag as the event handlers see it: which row, and the pointer's last `y`. */
  const live = useRef<{ id: string; y: number } | null>(null);
  /** A keyboard move waiting to land, so focus can follow the row to its new place. */
  const refocus = useRef<{ id: string; index: number } | null>(null);

  const slotNow = useCallback((y: number): number => {
    const host = list.current;
    if (host === null) return 0;
    const rows = Array.from(host.querySelectorAll('[data-reorder-row]'), (row) =>
      row.getBoundingClientRect(),
    );
    return slotAt(rows, y);
  }, []);

  const track = useCallback(
    (y: number): void => {
      const slot = slotNow(y);
      setDrag((current) =>
        current === null || current.slot === slot ? current : { ...current, slot },
      );
    },
    [slotNow],
  );

  const stop = useCallback((): void => {
    live.current = null;
    setDrag(null);
  }, []);

  /*
   * While a row is lifted: scroll when the pointer rests near an edge, keep the
   * slot current as the list moves underneath a still pointer (edge scrolling,
   * or the wheel), and let Escape put the row back.
   */
  const draggingId = drag?.id ?? null;
  useEffect(() => {
    if (draggingId === null) return;
    const host = list.current;
    const scroller = host === null ? null : scrollerOf(host);
    let frame: number | null = null;

    const step = (): void => {
      const current = live.current;
      if (current === null) return;
      if (scroller !== null) {
        // The page's own scroller is measured by the viewport, not by its box,
        // which is as tall as the whole document.
        const page = scroller === document.scrollingElement;
        const box = scroller.getBoundingClientRect();
        const delta = edgeScrollStep(
          current.y,
          page ? 0 : box.top,
          page ? window.innerHeight : box.bottom,
        );
        if (delta !== 0) scroller.scrollTop += delta;
      }
      track(current.y);
      frame = requestAnimationFrame(step);
    };
    if (typeof requestAnimationFrame === 'function') frame = requestAnimationFrame(step);

    const onKey = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape') stop();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKey);
    };
  }, [draggingId, track, stop]);

  /*
   * After a keyboard move, put focus back on the handle once the row has
   * arrived. Re-inserting a focused node drops its focus, and a second ↓ that
   * went nowhere would make the keyboard path useless for long moves.
   */
  useEffect(() => {
    const pending = refocus.current;
    if (pending === null || ids[pending.index] !== pending.id) return;
    refocus.current = null;
    const active = document.activeElement;
    if (active !== null && active !== document.body) return;
    const handles = list.current?.querySelectorAll<HTMLElement>('[data-reorder-handle]') ?? [];
    for (const handle of handles) {
      if (handle.dataset['reorderHandle'] === pending.id) handle.focus();
    }
  });

  const from = draggingId === null ? -1 : ids.indexOf(draggingId);
  const slot = drag?.slot ?? null;
  // A slot on either side of the lifted row is where it already is: no seam.
  const landing = slot === null || from === -1 || slot === from || slot === from + 1 ? null : slot;

  return {
    listRef(element) {
      list.current = element;
    },
    rowProps(id) {
      return { 'data-reorder-row': id };
    },
    handleProps(id) {
      return {
        'data-reorder-handle': id,
        onPointerDown(event) {
          // Primary button only; a right-click is not a drag.
          if (event.button > 0) return;
          event.preventDefault();
          holdPointer(event.currentTarget, event.pointerId, true);
          live.current = { id, y: event.clientY };
          setDrag({ id, slot: null });
        },
        onPointerMove(event) {
          const current = live.current;
          if (current === null) return;
          current.y = event.clientY;
          track(event.clientY);
        },
        onPointerUp(event) {
          const current = live.current;
          if (current === null) return;
          holdPointer(event.currentTarget, event.pointerId, false);
          // The last move's `y`, not the release's: the slot the user saw
          // marked is the slot the row goes to.
          const start = ids.indexOf(current.id);
          const to = indexAfterDrop(start, slotNow(current.y));
          stop();
          if (start !== -1 && to !== start) onPlace(current.id, to);
        },
        onPointerCancel: stop,
        onLostPointerCapture: stop,
        onKeyDown(event) {
          const start = ids.indexOf(id);
          if (start === -1) return;
          const last = ids.length - 1;
          const to =
            event.key === 'ArrowUp'
              ? start - 1
              : event.key === 'ArrowDown'
                ? start + 1
                : event.key === 'Home'
                  ? 0
                  : event.key === 'End'
                    ? last
                    : null;
          if (to === null) return;
          event.preventDefault();
          if (to < 0 || to > last || to === start) return;
          refocus.current = { id, index: to };
          onPlace(id, to);
        },
      };
    },
    isDragging: (id) => draggingId === id,
    dropEdge(id) {
      if (landing === null) return null;
      const index = ids.indexOf(id);
      if (index === landing) return 'before';
      if (landing === ids.length && index === ids.length - 1) return 'after';
      return null;
    },
  };
}
