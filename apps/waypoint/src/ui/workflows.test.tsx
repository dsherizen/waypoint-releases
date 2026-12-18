// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { renderWaypoint, type WaypointHarness } from '../test/renderWaypoint';

let h: WaypointHarness;
let user: UserEvent;

beforeEach(async () => {
  h = await renderWaypoint();
  user = userEvent.setup();
});
afterEach(() => {
  cleanup();
  h.db.close();
});

async function addItems(...titles: string[]): Promise<void> {
  const input = screen.getByRole('textbox', { name: 'Add an item' });
  for (const title of titles) {
    await user.type(input, `${title}{Enter}`);
    await within(screen.getByRole('region', { name: 'Up next' })).findByText(title);
  }
}

const nowPanel = (): HTMLElement => screen.getByRole('region', { name: 'Now' });
const upNext = (): HTMLElement => screen.getByRole('region', { name: 'Up next' });

describe('the checklist', () => {
  it('adds items and starts one as Now', async () => {
    await addItems('Write proposal', 'Call the bank');
    expect(within(nowPanel()).getByText('Nothing in Now')).toBeInTheDocument();
    expect(within(nowPanel()).getByText('Pick one to start:')).toBeInTheDocument();

    await user.click(within(upNext()).getAllByRole('button', { name: 'Start' })[0]!);
    await waitFor(() => {
      expect(within(nowPanel()).getByRole('textbox', { name: 'Title' })).toHaveValue(
        'Write proposal',
      );
    });
    expect(within(upNext()).getByRole('button', { name: 'Switch to' })).toBeInTheDocument();
    expect(within(upNext()).queryByText('Write proposal')).not.toBeInTheDocument();
  });

  it('asks where you left off when switching, and shows it on the item', async () => {
    await addItems('A', 'B');
    await user.click(within(upNext()).getAllByRole('button', { name: 'Start' })[0]!);
    await within(upNext()).findByRole('button', { name: 'Switch to' });

    await user.click(within(upNext()).getByRole('button', { name: 'Switch to' }));
    const dialog = await screen.findByRole('dialog', { name: 'Switching from “A”' });
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Where did you leave off?' }),
      'step 3 of the form{Enter}',
    );

    await waitFor(() => {
      expect(within(nowPanel()).getByRole('textbox', { name: 'Title' })).toHaveValue('B');
    });
    expect(within(upNext()).getByText('Left off: step 3 of the form')).toBeInTheDocument();
  });

  it('cancelling the switch keeps the current item', async () => {
    await addItems('A', 'B');
    await user.click(within(upNext()).getAllByRole('button', { name: 'Start' })[0]!);
    await user.click(await within(upNext()).findByRole('button', { name: 'Switch to' }));
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(nowPanel()).getByRole('textbox', { name: 'Title' })).toHaveValue('A');
  });

  it('Waiting parks the item and offers what to do while you wait', async () => {
    await addItems('Send contract', 'Expense report', 'Inbox');
    await user.click(within(upNext()).getAllByRole('button', { name: 'Start' })[0]!);
    await user.click(await within(nowPanel()).findByRole('button', { name: 'Waiting…' }));

    const dialog = await screen.findByRole('dialog', { name: '“Send contract” is waiting' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Waiting on' }), 'Legal');
    await user.click(within(dialog).getByRole('button', { name: 'Mark waiting' }));

    await within(nowPanel()).findByText('While you wait on one thing, pick one:');
    const waiting = screen.getByRole('region', { name: 'Waiting' });
    expect(within(waiting).getByText('Waiting on Legal')).toBeInTheDocument();

    await user.click(within(nowPanel()).getAllByRole('button', { name: 'Start' })[0]!);
    await waitFor(() => {
      expect(within(nowPanel()).getByRole('textbox', { name: 'Title' })).toHaveValue(
        'Expense report',
      );
    });

    await user.click(within(waiting).getByRole('button', { name: 'Back to list' }));
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Waiting' })).not.toBeInTheDocument();
    });
    expect(within(upNext()).getByText('Send contract')).toBeInTheDocument();
  });

  it('Done moves the item to a Done section that can be reopened', async () => {
    await addItems('Finish slides');
    await user.click(within(upNext()).getByRole('button', { name: 'Start' }));
    await user.click(await within(nowPanel()).findByRole('button', { name: '✓ Done' }));

    const done = await screen.findByRole('region', { name: 'Done' });
    await user.click(within(done).getByRole('button', { name: /Done/ }));
    expect(within(done).getByText('Finish slides')).toBeInTheDocument();

    await user.click(within(done).getByRole('checkbox', { name: 'Not done: Finish slides' }));
    await within(upNext()).findByText('Finish slides');
  });

  it('ticking a row checkbox completes it straight from the list', async () => {
    await addItems('Quick one');
    await user.click(within(upNext()).getByRole('checkbox', { name: 'Done: Quick one' }));
    await screen.findByRole('region', { name: 'Done' });
  });

  it('adds sub-steps and notes to the Now item', async () => {
    await addItems('Taxes');
    await user.click(within(upNext()).getByRole('button', { name: 'Start' }));
    const panel = nowPanel();
    await user.type(
      await within(panel).findByRole('textbox', { name: 'Add a step' }),
      'Find W-2{Enter}',
    );
    const step = await within(panel).findByRole('checkbox', { name: 'Done: Find W-2' });
    await user.click(step);
    await waitFor(() => {
      expect(within(nowPanel()).getByRole('checkbox', { name: 'Done: Find W-2' })).toBeChecked();
    });

    await user.click(within(nowPanel()).getByRole('button', { name: '+ Notes' }));
    await user.type(within(nowPanel()).getByRole('textbox', { name: 'Notes' }), 'Ask accountant');
    await user.tab();
    await waitFor(async () => {
      const snapshot = await h.services.repositories.checklist.loadSnapshot();
      expect(snapshot.items[0]?.notes).toBe('Ask accountant');
    });
  });

  it('keeps everything after a restart, including the running clock', async () => {
    await addItems('Long task');
    await user.click(within(upNext()).getByRole('button', { name: 'Start' }));
    await within(nowPanel()).findByRole('button', { name: 'Pause' });
    h.clock.advanceMinutes(65);
    await h.restart();
    expect(within(nowPanel()).getByRole('textbox', { name: 'Title' })).toHaveValue('Long task');
    expect(within(nowPanel()).getByText(/Total 1h 05m/)).toBeInTheDocument();
  });

  it('sets a timebox and shows when it is over', async () => {
    await addItems('Deep work');
    await user.click(within(upNext()).getByRole('button', { name: 'Start' }));
    await user.click(await within(nowPanel()).findByRole('button', { name: '25m' }));
    await within(nowPanel()).findByText('25:00 left');
    h.clock.advanceMinutes(26);
    await h.restart();
    expect(within(nowPanel()).getByText('Block over')).toBeInTheDocument();
  });

  it('toggles the widget', async () => {
    await user.click(screen.getByRole('button', { name: 'Show widget' }));
    await screen.findByRole('button', { name: 'Hide widget' });
    expect(h.platform.widgetVisible).toBe(true);
  });

  it('exports Markdown and a backup from Settings', async () => {
    await addItems('Report');
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const dialog = await screen.findByRole('dialog', { name: 'Settings' });
    await user.click(within(dialog).getByRole('button', { name: 'Export as Markdown…' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save backup…' }));
    await waitFor(() => {
      expect(h.platform.savedFiles).toHaveLength(2);
    });
    expect(h.platform.savedFiles[0]?.contents).toContain('- [ ] Report');
    expect(JSON.parse(h.platform.savedFiles[1]!.contents).format).toBe('waypoint-checklist-backup');
  });

  it('restores a backup only after confirmation', async () => {
    await addItems('Keep me');
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const dialog = await screen.findByRole('dialog', { name: 'Settings' });
    await user.click(within(dialog).getByRole('button', { name: 'Save backup…' }));
    await waitFor(() => {
      expect(h.platform.savedFiles).toHaveLength(1);
    });
    const backup = h.platform.savedFiles[0]!.contents;

    await user.keyboard('{Escape}');
    await addItems('Added later');
    expect(within(upNext()).getByText('Added later')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const again = await screen.findByRole('dialog', { name: 'Settings' });

    h.platform.nextOpenedFile = { path: 'b.json', contents: backup };
    h.platform.confirmAnswer = false;
    await user.click(within(again).getByRole('button', { name: 'Restore backup…' }));
    await waitFor(() => {
      expect(h.platform.confirmations).toHaveLength(1);
    });
    expect(within(upNext()).getByText('Added later')).toBeInTheDocument();

    h.platform.nextOpenedFile = { path: 'b.json', contents: backup };
    h.platform.confirmAnswer = true;
    await user.click(within(again).getByRole('button', { name: 'Restore backup…' }));
    await within(again).findByText('Restored 1 item from the backup.');
    await waitFor(() => {
      expect(within(upNext()).queryByText('Added later')).not.toBeInTheDocument();
    });
  });
});
