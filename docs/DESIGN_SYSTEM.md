# Design System

## Character

Calm, adult, technical, and quietly polished. It should resemble a useful personal instrument, not a wellness startup or classroom reward chart.

## Layout

- One page: the Now panel on top, then the add bar, Up next, Waiting, and Done (collapsed).
- A compact top bar holds only Show widget and Settings.
- The content column is about 46rem wide, with generous whitespace.
- The Now panel is the only accented card. Everything else is quiet rows.

## Color

Dark theme:

- Background: deep charcoal, not pure black.
- Surface: slightly lighter charcoal.
- Primary accent: muted teal.
- Secondary accent: restrained lime used sparingly.
- Text: warm near-white.
- Muted text: accessible gray.
- Warning: amber.
- Error: muted red.

Light theme:

- Warm off-white background.
- White or faint gray surfaces.
- Deep charcoal text.
- Same teal accent with accessible contrast.

Use CSS variables or design tokens. Verify contrast.

## Typography

- Use a clean system or bundled sans-serif font.
- Prominent numerals for active timers.
- Short headings.
- Avoid huge marketing-style hero text.

## Components

- Timers use plain tabular monospace numerals. There is no ring.
- One primary action per context: Done in the Now panel.
- The "Left off" note sits on a quiet amber band so it catches the eye when you return.
- Waiting rows say what they're waiting on, in muted text under the title.
- Empty states use one sentence and offer the next action (the pick list).

## Motion

- Small transitions are acceptable.
- Respect reduced-motion preferences.
- No celebratory animation.
- Timer animation must not cause unnecessary CPU use.

## Language

Prefer:

- “Continue from here.”
- “Save checkpoint.”
- “Resume task.”
- “What happened?”
- “Possible driver.”

Avoid:

- “You failed your streak.”
- “Crush your goals.”
- “Unlock your potential.”
- “Dopamine depleted.”
- “ADHD superpower.”

