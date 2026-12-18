// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { addItem, markWaiting, startItem } from '@checklist/actions/checklist';
import { Widget } from '@checklist/ui/Widget';
import { createServices, installBrowserStubs } from '../test/renderWaypoint';

let close: (() => void) | null = null;
afterEach(() => {
  cleanup();
  close?.();
  close = null;
});

function mount() {
  installBrowserStubs();
  const harness = createServices();
  close = () => {
    harness.db.close();
  };
  return harness;
}

describe('the widget', () => {
  it('shows the Now item with its clock and steps, and completes it', async () => {
    const h = mount();
    const id = await addItem(h.services, 'Write proposal');
    await startItem(h.services, id!);
    h.clock.advanceMinutes(4);
    const user = userEvent.setup();
    render(<Widget bootstrap={() => Promise.resolve(h.services)} />);

    expect(await screen.findByText('Write proposal')).toBeInTheDocument();
    expect(screen.getByText('4:00')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '✓ Done' }));
    await screen.findByText('Nothing in Now');
    expect(h.platform.announcements).toBeGreaterThan(0);
  });

  it('offers what to do while you wait, and switching asks where you left off', async () => {
    const h = mount();
    const a = await addItem(h.services, 'Send contract');
    await addItem(h.services, 'Expense report');
    await addItem(h.services, 'Inbox');
    await startItem(h.services, a!);
    await markWaiting(h.services, a!, 'Legal');
    const user = userEvent.setup();
    render(<Widget bootstrap={() => Promise.resolve(h.services)} />);

    await screen.findByText('While you wait on one thing, pick one:');
    await user.click(screen.getAllByRole('button', { name: 'Start' })[0]!);
    await screen.findByText('Expense report', { selector: '.widget__title' });

    await user.click(screen.getByRole('button', { name: 'Show the whole list' }));
    expect(await screen.findByText('on Legal')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Switch' }));
    await user.type(
      await screen.findByRole('textbox', { name: 'Where did you leave off?' }),
      'receipts sorted{Enter}',
    );
    await screen.findByText('Inbox', { selector: '.widget__title' });
    const snapshot = await h.services.repositories.checklist.loadSnapshot();
    expect(snapshot.items.find((item) => item.title === 'Expense report')?.leftOff).toBe(
      'receipts sorted',
    );
  });

  it('reloads when the main window changes something', async () => {
    const h = mount();
    render(<Widget bootstrap={() => Promise.resolve(h.services)} />);
    await screen.findByText('Nothing in Now');
    const id = await addItem(h.services, 'From the main window');
    await startItem(h.services, id!);
    act(() => {
      h.platform.emitDataChanged();
    });
    await waitFor(() => {
      expect(
        screen.getByText('From the main window', { selector: '.widget__title' }),
      ).toBeInTheDocument();
    });
  });

  it('adds an item to Up next without touching Now', async () => {
    const h = mount();
    const id = await addItem(h.services, 'Write proposal');
    await startItem(h.services, id!);
    const user = userEvent.setup();
    render(<Widget bootstrap={() => Promise.resolve(h.services)} />);
    await screen.findByText('Write proposal', { selector: '.widget__title' });

    await user.type(screen.getByRole('textbox', { name: 'Add an item' }), 'Call the bank{Enter}');
    await waitFor(async () => {
      const snapshot = await h.services.repositories.checklist.loadSnapshot();
      expect(snapshot.items.map((item) => item.title)).toEqual(['Write proposal', 'Call the bank']);
    });
    expect(screen.getByRole('textbox', { name: 'Add an item' })).toHaveValue('');
    expect(screen.getByText('Write proposal', { selector: '.widget__title' })).toBeInTheDocument();
    expect(h.platform.announcements).toBeGreaterThan(0);
  });

  it('hides itself and opens the main window', async () => {
    const h = mount();
    const user = userEvent.setup();
    render(<Widget bootstrap={() => Promise.resolve(h.services)} />);
    await screen.findByText('Nothing in Now');
    await user.click(screen.getByRole('button', { name: 'Open Waypoint' }));
    await user.click(screen.getByRole('button', { name: 'Hide the widget' }));
    expect(h.platform.focusRequests).toBe(1);
    expect(h.platform.hidSelfCount).toBe(1);
  });
});
