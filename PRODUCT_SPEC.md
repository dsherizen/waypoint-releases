# Waypoint: product spec

Waypoint is a private desktop checklist for what you're working on. It was built for an ADHD brain
with a lot of things on the go. It keeps one item in front of you. Switching is a deliberate act, so
your place is never lost. When you're stuck waiting on someone else, it tells you what to pick up.

There is no account, no server, no sync, and no tracking. Everything is in one SQLite file on this
computer.

## Concepts

| Thing | What it is |
|---|---|
| **Item** | One line of text, plus optional **sub-items** (checkable steps) and **notes**. |
| **Now** | The single item you're on. Its timer runs. At most one item is Now at a time. |
| **Up next** | Every other open item, in an order you set by dragging. |
| **Later** | Open items you aren't doing soon, parked in a collapsed section below Up next. They are never offered in "While you wait". |
| **Waiting** | Items blocked on something outside your control, each with a note saying what it's waiting on. Waiting items don't run a timer. |
| **Check back** | An optional time on a waiting item. When it comes, a notification says so, the widget comes up asking "Back to: X?", and the item is marked "Check back now". |
| **While you wait** | When nothing is Now, the first 3 Up next items are offered as "pick one". |
| **Where I left off** | A one-line note written when you switch away from or pause an item. It's shown when you come back. |
| **Done** | Ticked items. They're struck through in a collapsed Done section, and you can untick or clear them. |
| **Timebox** | An optional 15, 25, or 50 minute block on the Now item. When it ends, one notification says "Block over". |

## Flows

1. **Add.** Type in the add bar and press Enter. The item goes to the bottom of Up next.
2. **Start.** Click Start on an item and it becomes Now. Its timer counts up from stored timestamps.
3. **Switch.** Click "Switch to" on another item while one is Now. A dialog asks "Where did you leave
   off?" (optional, filled in with the last note). Submitting stops the current item, saves the note,
   and starts the new one. Cancel changes nothing.
4. **Pause.** Pause stops the Now item without starting another, using the same left-off question.
5. **Waiting.** "Waiting…" asks "Waiting on", "Check back" (No, In 1 hour, 3pm, Tomorrow 9am, or
   Custom), and, if the item is Now, "Where did you leave off?". "3pm" becomes "Tomorrow 3pm" once
   today's has passed. The item moves to Waiting and its timer stops. With nothing in Now, the panel says "While you wait
   on N things, pick one:" and lists the next 3 items. "Back to list" returns a waiting item to the
   bottom of Up next. Starting a waiting item brings it straight back as Now. Leaving Waiting clears
   the check-back time.
6. **Done.** Done on the Now item, or the checkbox on any row, moves the item to Done and stops its
   timer. Unticking returns it to the bottom of Up next. "Clear done" deletes done items after a
   confirmation.
7. **Details.** Click a row to expand it and edit the title, sub-items, notes, and left-off note, mark
   it waiting, or delete it (with confirmation). The Now panel edits its item in place.
8. **Reorder.** Drag the ⋮⋮ handle, or focus it and use the arrow keys, Home, and End. Up next,
   Later, and Waiting are ordered separately.
9. **Later.** "Move to Later" in an Up next item's details parks it at the bottom of Later (stopping
   its timer if it was Now). Later is collapsed by default and shows a count. "Back to Up next"
   returns an item to the bottom of Up next. Starting a Later item makes it Now.
10. **Widget.** "Show widget" opens a small always-on-top window.
   - Collapsed, it shows the Now item's title, timer, left-off note, timebox, checkable steps, and
     Done / Waiting / Pause.
   - With nothing in Now, it shows the "while you wait" pick list.
   - When a check-back time comes, the widget appears (without taking keyboard focus) with a card:
     "Back to: X?", what it's waiting on, Switch to it (asks where you left off on the current
     item), and Remind me… (15 min, 1 hour, 3pm, Tomorrow 9am, Custom, or No more reminders; the
     item stays waiting). The card stays until you choose.
   - An "+ Add an item" box adds to the bottom of Up next without changing Now.
   - ▾ expands it to the full Up next and Waiting lists. ⤢ opens the main window, and – hides the
     widget.
   - It sizes itself to its content and can be dragged by its header. Both windows stay in step.
11. **Quick add.** A global shortcut (default Ctrl+Alt+Z) opens a small add box over any app.
    Enter adds the item to the bottom of Up next and leaves Now unchanged. Escape or clicking away
    closes it.
12. **Idle check.** If the timer is running and there's no typing or clicking for N minutes (default
    10), Waypoint asks on return: "Were you working on X?". "Keep the time" changes nothing. "Cut it"
    ends the session at the moment input stopped.
13. **Tray.** Closing or minimising the main window hides it to the tray, so alerts still arrive. The
    tray menu has Show Waypoint, Show/Hide widget, and Quit. Launching Waypoint again shows the
    existing window.
14. **Settings.** Theme (System, Light, or Dark); alert sound on or off; idle check (Off, 5, 10, 15,
    or 30 minutes); the quick-add shortcut (empty turns it off); Start with Windows (starts in the
    tray); save a backup, restore a backup (validated, then confirmed), export as Markdown, and open
    the data folder.

## Rules

- Elapsed time is derived from session timestamps only. Sleep, restarts, and navigation never lose or
  invent time.
- Only one session can run, enforced by a unique index in the database.
- A daily automatic backup is written at startup to `backups/`, keeping the newest 14.
- Missing days are ordinary. There are no streaks, badges, confetti, scores, or shame messages.
- Language stays short and plain.

## Out of scope

Accounts, cloud sync, integrations (Todoist and others), due dates, recurring reminders, analytics,
and AI features. Notifications are limited to check-back times and block-over.
