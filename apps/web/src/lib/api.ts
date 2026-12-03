// Single entry point for REST calls, so PIN handling lives in one place.
//
// The server is open by default on a trusted show network. When an admin turns
// on the PIN, remote clients get a 401 with code PIN_REQUIRED; we surface that
// through `onPinRequired` so the UI can prompt, rather than each caller having
// to know about auth.

// Where the RFDeck server lives, from this client's point of view.
//
// This must NOT be hardcoded to localhost: a browser on another machine would
// then query its own machine and find nothing, which breaks every remote client
// — the normal case for a headless deployment.
//
// Three situations to tell apart:
//   • Served by the RFDeck server  → same origin, whatever host that is
//   • Vite dev server (port 5173)  → UI and API are on different ports
//   • Electron (file:// URL)       → no useful origin; the server is local
export function serverOrigin(): string {
  if (typeof window === 'undefined') return 'https://localhost:3000';

  const { protocol, port, origin } = window.location;

  // https, because the server always serves TLS now - see apps/server/src/tls.ts.
  if (protocol === 'file:') return 'https://localhost:3000';
  if (port === '5173' || port === '4173') return 'https://localhost:3000';

  return origin;
}

export const API_BASE = `${serverOrigin()}/api`;

const TOKEN_KEY = 'rfdeck-auth-token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

// Set by the auth provider at startup. Called whenever the server rejects us,
// including when a token expires mid-session because the admin set a re-auth
// interval.
let onPinRequired: (() => void) | null = null;
export function setPinRequiredHandler(fn: (() => void) | null): void {
  onPinRequired = fn;
}

// What an edition adds to every request and socket: a signed-in user's token,
// say. Set from the extension registry (see ../extensions/index.ts).
let extraHeaders: () => Record<string, string> = () => ({});
let extraSocketAuth: () => Record<string, unknown> = () => ({});
let onOtherUnauthorized: ((code: string) => void) | null = null;

export function setRequestHeaders(fn: () => Record<string, string>): void { extraHeaders = fn; }
export function setSocketAuth(fn: () => Record<string, unknown>): void { extraSocketAuth = fn; }
/** Called when the server refuses a request for a reason other than the PIN. */
export function setUnauthorizedHandler(fn: ((code: string) => void) | null): void { onOtherUnauthorized = fn; }

/** Who this browser is, for every request to the server. */
export function authHeaders(): Record<string, string> {
  const token = getToken();
  return { ...(token ? { 'x-rfdeck-token': token } : {}), ...extraHeaders() };
}

/** Who this browser is, for the socket handshake. */
export function socketAuth(): Record<string, unknown> {
  return { token: getToken(), ...extraSocketAuth() };
}

function noticeUnauthorized(code: unknown): void {
  if (code === 'PIN_REQUIRED') {
    setToken(null);
    onPinRequired?.();
  } else if (typeof code === 'string' && code) {
    onOtherUnauthorized?.(code);
  }
}

// Every request to the server carries who this browser is, however it is made.
//
// Only apiFetch used to add the PIN token, and sixteen calls go straight to
// fetch: with a PIN set, a browser on another machine was refused its settings,
// its inventory and discovery, whatever it had entered. Wrapping fetch once
// covers them all, and whatever is added later.
if (typeof window !== 'undefined' && !(window.fetch as any).__rfdeckAuth) {
  const nativeFetch = window.fetch.bind(window);
  const wrapped = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith(API_BASE)) return nativeFetch(input, init);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    for (const [name, value] of Object.entries(authHeaders())) {
      if (!headers.has(name)) headers.set(name, value);
    }
    const res = await nativeFetch(input, { ...init, headers });
    if (res.status === 401) {
      void res.clone().json().then(body => noticeUnauthorized(body?.code)).catch(() => {});
    }
    return res;
  };
  (wrapped as any).__rfdeckAuth = true;
  window.fetch = wrapped as typeof window.fetch;
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function apiFetch<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  // Who this browser is goes on by the fetch wrapper above.
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      // Only claim a JSON body when there is one. Fastify rejects an empty body
      // under this content type with 400 "Bad Request", which silently broke
      // every bodyless POST and DELETE routed through here — revoke-all, clear
      // alerts, delete show, unsubscribe — while calls that send a body worked.
      ...(init.body != null ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers ?? {}),
    },
  });

  if (res.status === 401) {
    // The fetch wrapper has already raised the right prompt.
    const body = await res.json().catch(() => ({}));
    throw new ApiError(body?.error ?? 'Authentication required', 401, body?.code);
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    // RFDeck's own routes put the explanation in `error`. Fastify's built-in
    // errors put a generic label there ("Bad Request") and the actual reason in
    // `message` — surface the specific one, or the label reads as the whole story.
    throw new ApiError(
      body?.message ?? body?.error ?? `Request failed (${res.status})`,
      res.status,
    );
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export interface AuthStatus {
  pinEnabled: boolean;
  isLocal: boolean;
  /** Whether THIS client is permitted to change access settings. */
  canConfigure: boolean;
  reauthHours: number;
  authenticated: boolean;
  /**
   * This install's certificate fingerprint, for the operator to compare against
   * what a client shows when pairing.
   *
   * Self-reported, so it is for display only - a man in the middle would serve
   * its own value too. The check is a person comparing two screens.
   */
  tlsFingerprint?: string;
}

export async function fetchAuthStatus(): Promise<AuthStatus> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/auth/status`, {
    headers: token ? { 'x-rfdeck-token': token } : {},
  });
  if (!res.ok) throw new ApiError('Could not reach the server', res.status);
  return res.json();
}

/**
 * The fingerprint in the form an operator reads aloud.
 *
 * Must match `shortFingerprint` in `apps/server/src/tls.ts`: the operator is
 * comparing this against what a console shows, so the two have to be formatted
 * identically or the check is unusable.
 */
export function shortFingerprint(spki: string): string {
  return (spki.match(/.{4}/g) ?? []).slice(0, 8).join('-').toUpperCase();
}

export async function submitPin(pin: string): Promise<boolean> {
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin }),
  });
  if (!res.ok) return false;
  const body = await res.json();
  setToken(body.token ?? null);
  return true;
}
