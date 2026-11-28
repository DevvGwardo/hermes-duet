// What an agent reply is allowed to load. Kept out of the React layer so the rule is testable.

// A stand-in origin to resolve a path against: all that matters is whether the result is still on it.
const SELF = 'https://app.invalid';

/**
 * An image in a delivered/received reply may only be one the app itself serves, or an inline data: image. Anything
 * else is a remote fetch the phone makes on render — a tracking pixel, an IP leak, or a beacon that tells a third
 * party the agent opened a page. The markdown renderer drops those rather than proxying them.
 */
export function sameOriginImage(src: string): boolean {
  const s = String(src ?? '').trim();
  if (!s) return false;
  if (/^data:image\//i.test(s)) return true;
  // Root-relative only, judged the way the browser will parse it: "//host/x" is protocol-relative and leaves the
  // origin, and so are "/\host/x" and "/<tab>/host/x", since URL parsing reads "\" as "/" and drops tabs and newlines.
  if (!s.startsWith('/')) return false;
  try {
    return new URL(s, SELF).origin === SELF;
  } catch {
    return false;
  }
}

/** The host an image was dropped from, for the alt text that replaces it. Never the full URL. */
export function droppedImageHost(src: string): string {
  try {
    // Only an absolute URL has a third-party host worth naming; anything else is "remote" rather than the app's own.
    return new URL(String(src ?? '')).host || 'remote';
  } catch {
    return 'remote';
  }
}
