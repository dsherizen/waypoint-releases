/**
 * Design-token guards.
 *
 * `docs/ACCEPTANCE_CRITERIA.md` requires that light and dark themes stay readable
 * and that the reduced-motion preference is respected. Those are easy to break
 * silently while adjusting colours, so they are checked here rather than by eye.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const STYLES_DIR = join(process.cwd(), 'packages', 'shared', 'src', 'styles');
const tokensCss = readFileSync(join(STYLES_DIR, 'tokens.css'), 'utf8');
const appCss = readFileSync(join(STYLES_DIR, 'app.css'), 'utf8');

/** Pulls the `--name: #value;` declarations out of a selector block. */
function readTheme(selectorFragment: string): Record<string, string> {
  const index = tokensCss.indexOf(selectorFragment);
  expect(index, `selector ${selectorFragment} not found`).toBeGreaterThan(-1);
  const open = tokensCss.indexOf('{', index);
  const close = tokensCss.indexOf('}', open);
  const block = tokensCss.slice(open + 1, close);

  const tokens: Record<string, string> = {};
  for (const match of block.matchAll(/--([a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{3,8})\s*;/g)) {
    const name = match[1];
    const value = match[2];
    if (name !== undefined && value !== undefined) tokens[name] = value.toLowerCase();
  }
  return tokens;
}

function channels(hex: string): [number, number, number] {
  const raw = hex.replace('#', '');
  const full =
    raw.length === 3
      ? raw
          .split('')
          .map((c) => c + c)
          .join('')
      : raw;
  return [0, 2, 4].map((offset) => Number.parseInt(full.slice(offset, offset + 2), 16) / 255) as [
    number,
    number,
    number,
  ];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = channels(hex).map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  ) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.1 contrast ratio. */
function contrast(a: string, b: string): number {
  const [lighter, darker] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x) as [
    number,
    number,
  ];
  return (lighter + 0.05) / (darker + 0.05);
}

const dark = readTheme(":root[data-theme='dark']");
const light = readTheme(":root[data-theme='light']");

/** [foreground token, background token, minimum ratio, what it is]. */
const PAIRINGS: ReadonlyArray<[string, string, number, string]> = [
  ['text', 'bg', 4.5, 'body text on the page background'],
  ['text', 'surface', 4.5, 'body text on a card'],
  ['text', 'surface-raised', 4.5, 'body text on a raised surface'],
  ['text-muted', 'bg', 4.5, 'muted text on the page background'],
  ['text-muted', 'surface', 4.5, 'muted text on a card'],
  ['text-muted', 'surface-raised', 4.5, 'muted text on a raised surface'],
  // bg-inset is the navigation rail and every input, so it needs the same checks.
  ['text', 'bg-inset', 4.5, 'body text on an inset surface'],
  ['text-muted', 'bg-inset', 4.5, 'muted text on an inset surface'],
  // --text-faint carries real small print (feed dates, "optional" markers, zero
  // counts), so it must clear AA on every surface it appears on, not a relaxed bar.
  ['text-faint', 'bg', 4.5, 'faint text on the page background'],
  ['text-faint', 'surface', 4.5, 'faint text on a card'],
  ['text-faint', 'surface-raised', 4.5, 'faint text on a raised surface'],
  ['text-faint', 'bg-inset', 4.5, 'faint text on an inset surface'],
  ['accent', 'bg', 4.5, 'accent text on the page background'],
  ['accent', 'surface', 4.5, 'accent text on a card'],
  ['accent', 'surface-raised', 4.5, 'accent text on a raised surface'],
  ['on-accent', 'accent', 4.5, 'label on a filled primary button'],
  ['lime', 'bg', 4.5, 'lime accent on the page background'],
  ['lime', 'surface', 4.5, 'lime accent on a card'],
  ['warning', 'bg', 4.5, 'warning text on the page background'],
  ['warning', 'surface', 4.5, 'warning text on a card'],
  ['error', 'bg', 4.5, 'error text on the page background'],
  ['error', 'surface', 4.5, 'error text on a card'],
  ['border', 'bg', 1.4, 'a border against the page background'],
  ['focus', 'bg', 3.0, 'the focus ring on the page background'],
  ['focus', 'surface', 3.0, 'the focus ring on a card'],
];

describe.each([
  ['dark', dark],
  ['light', light],
])('%s theme contrast', (themeName, theme) => {
  it('defines every token the pairings reference', () => {
    for (const [foreground, background] of PAIRINGS) {
      expect(
        theme[foreground],
        `--${foreground} missing from the ${themeName} theme`,
      ).toBeDefined();
      expect(
        theme[background],
        `--${background} missing from the ${themeName} theme`,
      ).toBeDefined();
    }
  });

  it.each(PAIRINGS)('%s on %s clears %f:1 (%s)', (foreground, background, minimum) => {
    const from = theme[foreground];
    const to = theme[background];
    if (from === undefined || to === undefined) throw new Error('missing token');
    const ratio = contrast(from, to);
    expect(
      ratio,
      `--${foreground} (${from}) on --${background} (${to}) is ${ratio.toFixed(2)}:1`,
    ).toBeGreaterThanOrEqual(minimum);
  });
});

describe('theme completeness', () => {
  it('defines the same token names in both themes', () => {
    expect(Object.keys(light).sort()).toEqual(Object.keys(dark).sort());
  });

  it('gives the dark theme a background that is not pure black', () => {
    expect(dark['bg']).not.toBe('#000000');
    expect(relativeLuminance(dark['bg'] ?? '#000000')).toBeGreaterThan(0);
  });

  it('gives the light theme a warm off-white background rather than pure white', () => {
    expect(light['bg']).not.toBe('#ffffff');
  });
});

describe('motion', () => {
  it('respects prefers-reduced-motion', () => {
    expect(appCss).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)/);
    const block = appCss.slice(appCss.indexOf('prefers-reduced-motion'));
    expect(block).toContain('transition-duration');
    expect(block).toContain('animation-duration');
    expect(block).toContain('animation-iteration-count');
  });

  it('has no looping animation anywhere', () => {
    expect(appCss).not.toMatch(/animation-iteration-count:\s*infinite/);
    expect(appCss).not.toMatch(/animation:[^;]*\binfinite\b/);
  });

  it('keeps transitions short enough to feel like an instrument, not a toy', () => {
    for (const match of appCss.matchAll(/transition-duration:\s*(\d+)ms/g)) {
      expect(Number(match[1])).toBeLessThanOrEqual(300);
    }
    for (const match of tokensCss.matchAll(/--duration-[a-z]+:\s*(\d+)ms/g)) {
      expect(Number(match[1])).toBeLessThanOrEqual(300);
    }
  });
});

describe('token discipline', () => {
  it('uses no hard-coded hex colour outside the token file', () => {
    // Every themed colour must come from a custom property, so switching theme
    // cannot leave a stray value behind. The modal scrim and the drop shadow are
    // translucent black in both themes and are written as `rgb(… / …%)`.
    const offenders = Array.from(appCss.matchAll(/#[0-9a-fA-F]{3,8}\b/g)).map((match) => match[0]);
    expect(offenders).toEqual([]);
  });
});
