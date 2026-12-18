// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { MINUTE_MS } from '@shared/domain/time';
import { addItem, markWaiting, setBlock, startItem } from '@checklist/actions/checklist';
import { QuickAdd } from '@checklist/ui/QuickAdd';
import { Widget } from '@checklist/ui/Widget';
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

const nowPanel = (): HTMLElement => screen.getByRole('region', { name: 'Now' });
const upNext = (): HTMLElement => screen.getByRole('region', { name: 'Up next' });

async function addItems(...titles: string[]): Promise<void> {
  const input = screen.getByRole('textbox', { name: 'Add an item' });
  for (const title of titles) {
    await user.type(input, `${title}{Enter}`);
    await within(upNext()).findByText(title);
  }
}

describe('check back', () => {
  it('the waiting prompt sets a check-back time, shown on the row', async () => {
    await addItems('Send contract');
    await user.click(within(upNext()).getByRole('button', { name: 'Start' }));
    await user.click(await within(nowPanel()).findByRole('button', { name: 'Waiting…' }));
    const dialog = await screen.findByRole('dialog', { name: '“Send contract” is waiting' });
    const choices = within(dialog).getByRole('radiogroup', { name: 'Check back' });
    expect(within(choices).getByRole('radio', { name: 'No' })).toBeChecked();
    await user.click(within(choices).getByRole('radio', { name: 'In 1 hour' }));
    await user.click(within(dialog).getByRole('button', { name: 'Mark waiting' }));

    const waiting = await screen.findByRole('region', { name: 'Waiting' });
    expect(within(waiting).getByText(/check back/)).toBeInTheDocument();
    const [item] = (await h.services.repositories.checklist.loadSnapshot()).items;
    expect(Date.parse(item!.checkAt!)).toBe(h.clock.now() + 60 * MINUTE_MS);
  });

  it('a custom time comes from the date and time field', async () => {
    await addItems('Invoice');
    await user.click(within(upNext()).getByText('Invoice'));
    await user.click(await screen.findByRole('button', { name: 'Mark waiting…' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('radio', { name: 'Custom' }));
    const field = within(dialog).getByLabelText('Check back at');
    await user.clear(field);
    await user.type(field, '2026-12-20T15:30');
    await user.click(within(dialog).getByRole('button', { name: 'Mark waiting' }));
    await screen.findByRole('region', { name: 'Waiting' });
    const [item] = (await h.services.repositories.checklist.loadSnapshot()).items;
    expect(Date.parse(item!.checkAt!)).toBe(new Date(2026, 11, 20, 15, 30).getTime());
  });

  it('when due, notifies once and marks the item in Waiting and the widget', async () => {
    const id = await addItem(h.services, 'Contract');
    await markWaiting(h.services, id!, 'Legal', undefined, h.clock.now() + MINUTE_MS);
    h.clock.advanceMinutes(2);
    await h.restart();

    const waiting = await screen.findByRole('region', { name: 'Waiting' });
    expect(within(waiting).getByText('Check back now')).toBeInTheDocument();
    await waitFor(() => {
      expect(h.platform.notifications).toEqual([
        { title: 'Check back: Contract', body: 'Waiting on Legal.', sound: true },
      ]);
    });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(h.platform.notifications).toHaveLength(1);

    expect(h.platform.widgetVisible).toBe(true);

    cleanup();
    render(<Widget bootstrap={() => Promise.resolve(h.services)} />);
    const card = await screen.findByRole('region', { name: 'Check back' });
    expect(within(card).getByText('Contract')).toBeInTheDocument();
    expect(within(card).getByText('Waiting on Legal.')).toBeInTheDocument();
  });
});

describe('the check-back card in the widget', () => {
  async function dueWidget(withNow: boolean) {
    if (withNow) {
      const other = await addItem(h.services, 'Inbox');
      await startItem(h.services, other!);
    }
    const id = await addItem(h.services, 'Egnyte issue');
    await markWaiting(h.services, id!, 'vendor', undefined, h.clock.now() - MINUTE_MS);
    cleanup();
    render(<Widget bootstrap={() => Promise.resolve(h.services)} />);
    return { id: id!, card: await screen.findByRole('region', { name: 'Check back' }) };
  }

  it('Switch to it asks where you left off, then makes it Now', async () => {
    const { id, card } = await dueWidget(true);
    await user.click(within(card).getByRole('button', { name: 'Switch to it' }));
    await user.type(
      await screen.findByRole('textbox', { name: 'Where did you leave off?' }),
      'triage{Enter}',
    );
    await screen.findByText('Egnyte issue', { selector: '.widget__title' });
    expect(screen.queryByRole('region', { name: 'Check back' })).not.toBeInTheDocument();
    const item = await h.services.repositories.checklist.getItem(id);
    expect(item).toMatchObject({ status: 'open', checkAt: null });
  });

  it('Remind me sets the next check-back, a custom time, or none', async () => {
    const { id, card } = await dueWidget(false);
    const remindMe = async (): Promise<HTMLElement> => {
      const region = await screen.findByRole('region', { name: 'Check back' });
      await user.click(within(region).getByRole('button', { name: 'Remind me…' }));
      return within(region).getByRole('group', { name: 'Remind me' });
    };
    const checkAt = async (): Promise<string | null | undefined> =>
      (await h.services.repositories.checklist.getItem(id))?.checkAt;
    const gone = async (): Promise<void> => {
      await waitFor(() => {
        expect(screen.queryByRole('region', { name: 'Check back' })).not.toBeInTheDocument();
      });
    };
    expect(card).toBeInTheDocument();

    await user.click(within(await remindMe()).getByRole('button', { name: '15 min' }));
    await gone();
    expect(Date.parse((await checkAt())!)).toBe(h.clock.now() + 15 * MINUTE_MS);

    h.clock.advanceMinutes(16);
    cleanup();
    render(<Widget bootstrap={() => Promise.resolve(h.services)} />);
    const choices = await remindMe();
    await user.click(within(choices).getByRole('button', { name: 'Custom' }));
    const field = within(choices).getByLabelText('Remind me at');
    await user.clear(field);
    await user.type(field, '2026-12-21T09:30');
    await user.click(within(choices).getByRole('button', { name: 'Set' }));
    await gone();
    expect(Date.parse((await checkAt())!)).toBe(new Date(2026, 11, 21, 9, 30).getTime());

    h.clock.set(new Date(2026, 11, 21, 10, 0).getTime());
    cleanup();
    render(<Widget bootstrap={() => Promise.resolve(h.services)} />);
    await user.click(within(await remindMe()).getByRole('button', { name: 'No more reminders' }));
    await gone();
    expect(await h.services.repositories.checklist.getItem(id)).toMatchObject({
      status: 'waiting',
      checkAt: null,
    });
  });
});

describe('block over', () => {
  it('sends one notification, silent when the sound setting is off', async () => {
    await h.services.repositories.settings.save({ alertSound: false });
    const id = await addItem(h.services, 'Deep work');
    await startItem(h.services, id!);
    await setBlock(h.services, 25);
    h.clock.advanceMinutes(26);
    await h.restart();
    await waitFor(() => {
      expect(h.platform.notifications).toEqual([
        { title: 'Block over', body: 'Deep work', sound: false },
      ]);
    });
  });
});

describe('the idle check', () => {
  it('asks on return and cuts the time back to when input stopped', async () => {
    const id = await addItem(h.services, 'Report');
    await startItem(h.services, id!);
    await h.restart();
    const start = h.clock.now();

    h.clock.advanceMinutes(30);
    h.platform.idle = 25 * MINUTE_MS;
    await new Promise((resolve) => setTimeout(resolve, 60));
    h.platform.idle = 500;
    const dialog = await screen.findByRole('dialog', { name: 'Were you working on “Report”?' });
    expect(h.platform.focusRequests).toBeGreaterThan(0);

    await user.click(within(dialog).getByRole('button', { name: 'Cut it' }));
    await within(nowPanel()).findByText('Nothing in Now');
    const [session] = (await h.services.repositories.checklist.loadSnapshot()).sessions;
    expect(Date.parse(session!.endedAt!)).toBe(start + 5 * MINUTE_MS);
  });

  it('keeping the time leaves the timer running', async () => {
    const id = await addItem(h.services, 'Report');
    await startItem(h.services, id!);
    await h.restart();
    h.clock.advanceMinutes(15);
    h.platform.idle = 12 * MINUTE_MS;
    await new Promise((resolve) => setTimeout(resolve, 60));
    h.platform.idle = 0;
    const dialog = await screen.findByRole('dialog', { name: 'Were you working on “Report”?' });
    await user.click(within(dialog).getByRole('button', { name: 'Keep the time' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await h.services.repositories.checklist.runningSession()).not.toBeNull();
  });
});

describe('Later', () => {
  it('moves an item to a collapsed Later section and back to Up next', async () => {
    await addItems('Taxes', 'Email');
    await user.click(within(upNext()).getByText('Taxes'));
    await user.click(await within(upNext()).findByRole('button', { name: 'Move to Later' }));

    const later = await screen.findByRole('region', { name: 'Later' });
    const toggle = within(later).getByRole('button', { name: /Later/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(within(later).queryByText('Taxes')).not.toBeInTheDocument();
    expect(within(nowPanel()).queryByText('Taxes')).not.toBeInTheDocument();

    await user.click(toggle);
    await user.click(within(later).getByRole('button', { name: 'Back to Up next' }));
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Later' })).not.toBeInTheDocument();
    });
    const titles = within(upNext())
      .getAllByRole('button', { expanded: false })
      .map((button) => button.textContent);
    expect(titles).toEqual(['Email', 'Taxes']);
  });
});

describe('quick add, tray, and start-up', () => {
  it('registers the hotkey, which opens the quick-add box', async () => {
    await waitFor(() => {
      expect(h.platform.shortcuts.has('Ctrl+Alt+Z')).toBe(true);
    });
    act(() => {
      h.platform.shortcuts.get('Ctrl+Alt+Z')!();
    });
    await waitFor(() => {
      expect(h.platform.quickAddShown).toBe(1);
    });
  });

  it('says so when the hotkey is taken, and a new one can be saved', async () => {
    cleanup();
    h.db.close();
    h = await renderWaypoint({ takenShortcuts: ['Ctrl+Alt+Z'] });
    await screen.findByText(/quick-add shortcut Ctrl\+Alt\+Z could not be set/);

    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const dialog = await screen.findByRole('dialog', { name: 'Settings' });
    const field = within(dialog).getByRole('textbox', { name: /Quick add shortcut/ });
    await user.clear(field);
    await user.type(field, 'Ctrl+Alt+N');
    await user.click(within(dialog).getByRole('button', { name: 'Save shortcut' }));
    await waitFor(() => {
      expect(h.platform.shortcuts.has('Ctrl+Alt+N')).toBe(true);
    });
  });

  it('the tray toggles the widget', async () => {
    act(() => {
      h.platform.emitWidgetToggle();
    });
    await screen.findByRole('button', { name: 'Hide widget' });
    expect(h.platform.widgetVisible).toBe(true);
  });

  it('Settings turns Start with Windows on, and the idle check off', async () => {
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const dialog = await screen.findByRole('dialog', { name: 'Settings' });
    const box = within(dialog).getByRole('checkbox', { name: /Start with Windows/ });
    await waitFor(() => {
      expect(box).toBeEnabled();
    });
    await user.click(box);
    await waitFor(() => {
      expect(h.platform.autostart).toBe(true);
    });
    await user.click(within(dialog).getByRole('radio', { name: 'Off' }));
    await waitFor(async () => {
      expect((await h.services.repositories.settings.load()).idleMinutes).toBe(0);
    });
  });
});

describe('the quick-add box', () => {
  it('Enter adds to the bottom of Up next without touching Now, then hides', async () => {
    const first = await addItem(h.services, 'Now item');
    await startItem(h.services, first!);
    cleanup();
    render(<QuickAdd bootstrap={() => Promise.resolve(h.services)} />);
    await user.type(await screen.findByRole('textbox', { name: 'Quick add' }), 'Call Sam{Enter}');
    await waitFor(() => {
      expect(h.platform.hidSelfCount).toBe(1);
    });
    const snapshot = await h.services.repositories.checklist.loadSnapshot();
    expect(snapshot.items.map((item) => item.title)).toEqual(['Now item', 'Call Sam']);
    expect((await h.services.repositories.checklist.runningSession())?.itemId).toBe(first);
    expect(h.platform.announcements).toBeGreaterThan(0);
  });

  it('Escape closes it without adding', async () => {
    cleanup();
    render(<QuickAdd bootstrap={() => Promise.resolve(h.services)} />);
    await user.type(await screen.findByRole('textbox', { name: 'Quick add' }), 'Nope{Escape}');
    expect(h.platform.hidSelfCount).toBe(1);
    expect((await h.services.repositories.checklist.loadSnapshot()).items).toEqual([]);
  });
});
