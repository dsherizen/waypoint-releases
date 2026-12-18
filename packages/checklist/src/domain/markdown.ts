/** The board as a Markdown checklist, for pasting or keeping. */

import type { Board, ItemView } from './board';
import { formatSpent } from './tracking';

function indent(text: string, prefix: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => `${prefix}${line}`)
    .join('\n');
}

function itemLines(entry: ItemView, checked: boolean): string {
  const { item } = entry;
  const lines: string[] = [];
  const time = entry.spentMs > 0 ? ` (${formatSpent(entry.spentMs)})` : '';
  lines.push(`- [${checked ? 'x' : ' '}] ${item.title}${time}`);
  if (item.status === 'waiting' && item.waitingOn.trim() !== '') {
    lines.push(`  - Waiting on: ${item.waitingOn.trim()}`);
  }
  if (item.leftOff.trim() !== '' && item.status !== 'done') {
    lines.push(`  - Left off: ${item.leftOff.trim()}`);
  }
  for (const sub of entry.subItems) {
    lines.push(`  - [${sub.done ? 'x' : ' '}] ${sub.title}`);
  }
  if (item.notes.trim() !== '') {
    lines.push('', indent(item.notes.trim(), '  > '), '');
  }
  return lines.join('\n');
}

export function boardToMarkdown(board: Board, exportedAt: Date): string {
  const sections: string[] = [
    `# Waypoint checklist`,
    '',
    `Exported ${exportedAt.toLocaleString()}`,
  ];
  const section = (title: string, entries: readonly ItemView[], checked = false): void => {
    if (entries.length === 0) return;
    sections.push('', `## ${title}`, '', ...entries.map((entry) => itemLines(entry, checked)));
  };
  section('Now', board.now === null ? [] : [board.now]);
  section('Up next', board.upNext);
  section('Later', board.later);
  section('Waiting', board.waiting);
  section('Done', board.done, true);
  return `${sections.join('\n').replace(/\n{3,}/g, '\n\n')}\n`;
}
