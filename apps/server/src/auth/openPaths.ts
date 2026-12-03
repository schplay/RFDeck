// Endpoints reachable before authentication. Everything else is gated when the
// admin has enabled a PIN; /auth/status is how a client discovers it needs one.
export const OPEN_PATHS = new Set([
  '/api/auth/status', '/api/auth/login', '/health',
  // The Micboard display. A wall-mounted screen cannot type a PIN, and the PIN
  // exists to prevent unauthorised *changes* rather than to hide telemetry —
  // so reading is allowed without one. Scoped to what a display needs: this
  // endpoint carries only who is on each channel, never inventory, event
  // history, or anything that could be written.
  '/api/micboard',
]);

// Further reads the Micboard needs, matched by METHOD as well as path.
//
// The set above cannot express that: it matches a path whatever the verb, and
// /api/live answers POST and DELETE as well as GET. Listing it there would
// have let anyone on the network go live — or stand the whole rig down —
// without the PIN. Reading is exempt; changing never is.
function isOpenRead(method: string, path: string): boolean {
  if (method !== 'GET') return false;
  // Whether anything is running, and whose cast is on the wall.
  if (path === '/api/live') return true;
  // Coming back from meros.co's sign-in page. A navigation, so it carries no
  // PIN token; it is bound instead to the browser that began the sign-in by
  // the state cookie, which only a call that passed the PIN can set.
  if (path === '/api/cloud/signin/callback') return true;
  // Headshots. A prefix rather than a fixed path because the id is in the URL.
  return /^\/api\/performers\/[\w-]+\/photo$/.test(path);
}

/**
 * Does this request reach the application without a PIN?
 *
 * Pulled out of the gate hook so it can be tested. Membership of `OPEN_PATHS` is
 * not the same claim as the gate honouring it, and the difference is not
 * academic: a route was once added and left out of that set, which made the
 * feature needing it unreachable on exactly the installs that enable a PIN.
 *
 * Takes the method as well as the path, because some exemptions are reads only.
 */
export function needsNoPin(method: string, path: string): boolean {
  return OPEN_PATHS.has(path) || isOpenRead(method, path);
}
