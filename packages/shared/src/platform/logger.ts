/**
 * The only place allowed to write to the console.
 *
 * docs/PRIVACY_AND_SAFETY.md forbids logging private content. Nothing here
 * accepts user-entered text: callers pass a short operation label, and the
 * detail is a message from an `Error`, never a database row or note. Output is
 * additionally suppressed in production builds.
 */

/* eslint-disable no-console */

const isDevelopment = import.meta.env.DEV;

/** Extracts a message safe to display, discarding any attached payload. */
export function describeError(error: unknown): string {
  if (error instanceof Error && error.message.length > 0) return error.message;
  return 'An unexpected problem occurred.';
}

/**
 * Reports a failed operation. `operation` must be a fixed developer-written
 * label such as `'save checkpoint'`.
 */
export function reportFailure(operation: string, error: unknown): void {
  if (!isDevelopment) return;
  console.error(`[waypoint] ${operation}: ${describeError(error)}`);
}
