# Acceptance criteria

Waypoint is done when all of these hold. Automated coverage is noted next to each.

## Checklist

- [ ] Adding an item puts it at the bottom of Up next. Blank titles are ignored. (`checklist.test.ts`, `workflows.test.tsx`)
- [ ] Items have editable titles, notes, and sub-items that can be ticked, renamed, removed, and added. (both)
- [ ] Up next and Waiting can be reordered by drag and by keyboard. (`checklist.test.ts`, `useDragReorder.test.ts`)
- [ ] Ticking an item moves it to Done. Unticking returns it to Up next. Clear done removes only done items, after a confirmation. (both)
- [ ] Deleting an item asks first and removes its sub-items and time.

## Now and switching

- [ ] Start makes an item Now and runs its timer. Only one item can be Now. (`checklist.test.ts`, DB index)
- [ ] Switching asks "Where did you leave off?", saves the answer on the item you left, and shows it when you return. Cancel changes nothing. (`workflows.test.tsx`, `widget.test.tsx`)
- [ ] Pause stops the timer without starting another item.
- [ ] Time per item is derived from timestamps and survives a restart. (`tracking.test.ts`, `checklist.test.ts`, `workflows.test.tsx`)
- [ ] An optional 15, 25, or 50 minute timebox shows the time left and then "Block over". (`workflows.test.tsx`)

## Waiting

- [ ] Waiting asks what the item is waiting on, stops its timer, and lists it under Waiting. (both)
- [ ] With nothing in Now, the next 3 items are offered under "While you wait…". (`board.test.ts`, `workflows.test.tsx`)
- [ ] "Back to list" and Start both return a waiting item to the list.
- [ ] The waiting prompt offers Check back: No, In 1 hour, 3pm, Tomorrow 9am, or a custom time. (`alerts.test.ts`, `features21.test.tsx`)
- [ ] When a check-back time comes, one notification is sent, the widget comes up with a "Back to: X?" card (Switch to it, or Remind me… with a new time or no more reminders), and the item is marked "Check back now" in Waiting. Leaving Waiting clears it. (`checklist.test.ts`, `features21.test.tsx`)

## Later

- [ ] "Move to Later" parks an item at the bottom of a Later section, collapsed by default, and stops its timer if it was Now. "Back to Up next" returns it to the bottom of Up next. (`checklist.test.ts`, `features21.test.tsx`)
- [ ] Later items are never offered in "While you wait", and are exported under their own heading. (`board.test.ts`)

## Alerts and idle

- [ ] When a timebox ends, one "Block over" notification is sent. The sound can be turned off in Settings. (`alerts.test.ts`, `features21.test.tsx`)
- [ ] With the timer running and no input for the set minutes (default 10), Waypoint asks on return "Were you working on X?". Keep changes nothing; Cut ends the session when input stopped. (`alerts.test.ts`, `checklist.test.ts`, `features21.test.tsx`)

## Quick add, tray, and start-up

- [ ] Ctrl+Alt+Z (changeable in Settings) opens a quick-add box from any app. Enter adds to the bottom of Up next without changing Now; Escape closes it. A taken shortcut is reported. (`features21.test.tsx`)
- [ ] Closing the main window hides it to the tray. The tray menu shows Waypoint, shows or hides the widget, and quits. A second launch shows the existing window. (by eye)
- [ ] Start with Windows can be turned on and off in Settings, and starts in the tray. (`features21.test.tsx`, by eye)

## Widget

- [ ] It shows Now with its timer and steps, plus Done / Waiting / Pause. With nothing in Now, it shows the pick list. (`widget.test.tsx`)
- [ ] It expands to the full list, switches with the left-off prompt, hides itself, and opens the main window. (`widget.test.tsx`)
- [ ] The two windows stay in step through the data-changed event. (`widget.test.tsx`)

## Data

- [ ] Everything persists across restarts. (`workflows.test.tsx`)
- [ ] Backup, validated restore with confirmation and rollback, and Markdown export all work. Version 1 backups still restore; newer ones are refused. (`restore.test.ts`, `workflows.test.tsx`)
- [ ] A daily automatic backup runs, keeping 14. (`autoBackup.test.ts`)
- [ ] There are no network calls, telemetry, accounts, or external services.

## Quality

- [ ] `npm run verify` passes: format, lint, strict type check, tests, and build.
- [ ] `npm run waypoint:release` produces `installer/Waypoint-Setup.exe`.
- [ ] Light and dark themes meet contrast requirements, and reduced motion is respected. (`tokens.test.ts`)
