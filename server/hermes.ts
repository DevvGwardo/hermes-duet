import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { GatewayProfile } from '../shared/types';
import { config } from './config';
import { kv, newId } from './db';
import { UserError } from './errors';

/** API key: explicit env first, then the gateway's own ~/.hermes/.env (read-only). */
function apiKey(): string {
  if (config.hermesKey) return config.hermesKey;
  if (process.env.NODE_ENV === 'test') return '';
  const envPath = join(config.hermesHome, '.env');
  if (existsSync(envPath)) {
    const m = readFileSync(envPath, 'utf8').match(/^\s*API_SERVER_KEY\s*=\s*['"]?([^'"\n]+)['"]?\s*$/m);
    if (m) return m[1].trim();
  }
  return '';
}

const key = apiKey();
const SESSION_KEY = config.sessionScope;

function gatewayKey(url: string): string {
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return '';
  }
  if (target.origin === new URL(config.hermesUrl).origin) return key;
  const raw = process.env.DUET_GATEWAY_KEYS?.trim();
  if (!raw) return '';
  try {
    const map = JSON.parse(raw) as Record<string, unknown>;
    const found = map[url] ?? map[target.origin];
    return typeof found === 'string' ? found.trim() : '';
  } catch {
    return '';
  }
}

function headers(extra: Record<string, string> = {}, url = activeGatewayUrl()) {
  const credential = gatewayKey(url);
  return {
    ...(credential ? { authorization: `Bearer ${credential}` } : {}),
    'content-type': 'application/json',
    'x-hermes-session-key': SESSION_KEY,
    ...extra,
  };
}

export class HermesError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function normalizeGatewayUrl(raw: string): string {
  const s = String(raw ?? '').trim();
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    throw new UserError('gateway url must be a valid http:// or https:// URL');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw new UserError('gateway url must start with http:// or https://');
  }
  if (u.username || u.password) {
    throw new UserError('gateway url must not embed credentials');
  }
  return u.toString().replace(/\/+$/, '');
}

const DEFAULT_GATEWAY_ID = 'gw-default';

function readGatewayState(): { profiles: GatewayProfile[]; active_id: string } {
  const primary: GatewayProfile = {
    id: DEFAULT_GATEWAY_ID,
    name: 'Primary host',
    url: normalizeGatewayUrl(config.hermesUrl),
    is_default: true,
  };
  const saved = kv.get<GatewayProfile[]>('gateway_profiles', []);
  const extras = Array.isArray(saved)
    ? saved.filter((g) => g && typeof g.id === 'string' && g.id !== DEFAULT_GATEWAY_ID && typeof g.url === 'string' && typeof g.name === 'string')
    : [];
  const profiles = [primary, ...extras];
  const savedActive = kv.get<string>('active_gateway_id', DEFAULT_GATEWAY_ID);
  const active_id = profiles.some((p) => p.id === savedActive) ? savedActive : DEFAULT_GATEWAY_ID;
  return { profiles, active_id };
}

export function activeGatewayUrl(): string {
  const { profiles, active_id } = readGatewayState();
  return profiles.find((p) => p.id === active_id)?.url ?? config.hermesUrl;
}

export const gateways = {
  list(): { profiles: GatewayProfile[]; active_id: string } {
    return readGatewayState();
  },
  add(input: { name: string; url: string }): { profile: GatewayProfile; state: { profiles: GatewayProfile[]; active_id: string } } {
    const name = String(input.name ?? '').trim();
    if (!name || name.length > 48) throw new UserError('gateway name must be 1–48 characters');
    const url = normalizeGatewayUrl(input.url);
    const parsed = new URL(url);
    const local = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '::1';
    if (parsed.protocol === 'http:' && !local) throw new UserError('remote gateways must use https');
    const { profiles } = readGatewayState();
    if (profiles.some((p) => p.url === url)) throw new UserError('a gateway profile with that URL already exists');
    if (profiles.length >= 12) throw new UserError('maximum of 12 gateway profiles reached');
    const profile: GatewayProfile = { id: `gw-${newId().slice(-6)}`, name, url };
    const extras = [...profiles.filter((p) => !p.is_default), profile];
    kv.set('gateway_profiles', extras);
    return { profile, state: readGatewayState() };
  },
  select(id: string): { profiles: GatewayProfile[]; active_id: string } {
    const state = readGatewayState();
    const profile = state.profiles.find((p) => p.id === id);
    if (!profile) throw new UserError('gateway profile not found', 404);
    if (profile.id !== DEFAULT_GATEWAY_ID && !gatewayKey(profile.url)) {
      throw new UserError('configure this gateway key in DUET_GATEWAY_KEYS before selecting it');
    }
    kv.set('active_gateway_id', id);
    return readGatewayState();
  },
  remove(id: string): { profiles: GatewayProfile[]; active_id: string } {
    if (id === DEFAULT_GATEWAY_ID) throw new UserError('cannot remove the primary gateway profile');
    const state = readGatewayState();
    const extras = state.profiles.filter((p) => !p.is_default && p.id !== id);
    if (extras.length === state.profiles.filter((p) => !p.is_default).length) {
      throw new UserError('gateway profile not found', 404);
    }
    kv.set('gateway_profiles', extras);
    if (state.active_id === id) kv.set('active_gateway_id', DEFAULT_GATEWAY_ID);
    return readGatewayState();
  },
  async healthOf(url: string): Promise<boolean> {
    try {
      const res = await fetch(`${normalizeGatewayUrl(url)}/health`, { signal: AbortSignal.timeout(4000) });
      return res.ok;
    } catch {
      return false;
    }
  },
};

async function req<T>(method: string, path: string, body?: unknown, extra?: Record<string, string>): Promise<T> {
  const gateway = activeGatewayUrl();
  const res = await fetch(`${gateway}${path}`, {
    method,
    headers: headers(extra, gateway),
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {}
  if (!res.ok) throw new HermesError(res.status, data?.error?.message ?? data?.error ?? text.slice(0, 300) ?? res.statusText);
  return data as T;
}

export interface RunEvent {
  event: string;
  run_id?: string;
  seq?: number;
  [k: string]: any;
}

export interface SseFrame {
  data: string;
  id?: number;
  name?: string;
}

export function parseSseFrame(frame: string): SseFrame | null {
  const data: string[] = [];
  let id: number | undefined;
  let name: string | undefined;
  for (const line of frame.split(/\r?\n/)) {
    if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
    else if (line.startsWith('id:')) id = Number(line.slice(3).trim());
    else if (line.startsWith('event:')) name = line.slice(6).trim();
  }
  if (data.length === 0) return null;
  return { data: data.join('\n'), id, name };
}

export const hermes = {
  hasKey: () => !!key,

  async health(): Promise<boolean> {
    try {
      const res = await fetch(`${activeGatewayUrl()}/health`, { signal: AbortSignal.timeout(4000) });
      return res.ok;
    } catch {
      return false;
    }
  },

  /** True if the gateway accepts our key (an authenticated, side-effect-free GET). */
  async checkAuth(): Promise<boolean> {
    try {
      await req('GET', '/v1/models');
      return true;
    } catch {
      return false;
    }
  },

  /** Installed skills, the same set `/skills list` shows: `{ data: [{ name, description, category }] }`. */
  skills: () => req<{ data?: unknown }>('GET', '/v1/skills'),
  /** Toolsets the API-server agent exposes: `{ data: [{ name, label, enabled, ... }] }`. */
  toolsets: () => req<{ data?: unknown }>('GET', '/v1/toolsets'),

  startRun(p: { input: string; session_id: string; instructions: string; idempotencyKey: string }) {
    return req<{ run_id: string; status: string }>(
      'POST',
      '/v1/runs',
      { input: p.input, session_id: p.session_id, instructions: p.instructions, model: config.hermesModel },
      { 'idempotency-key': p.idempotencyKey },
    );
  },

  getRun(runId: string) {
    return req<{
      status: string;
      output?: string;
      error?: any;
      pending_controls?: any[];
      execution_generation?: number;
      admission_id?: string;
      /** Steer text the run ended without delivering, returned for the client to replay. */
      pending_steer?: string;
    }>(
      'GET',
      `/v1/runs/${encodeURIComponent(runId)}`,
    );
  },

  stop: (runId: string) => req('POST', `/v1/runs/${encodeURIComponent(runId)}/stop`, {}),
  /** Acknowledge a run whose owner died (gateway restart) so Hermes unpauses its session. */
  resolveUnknown: (runId: string, admission_id: string, execution_generation: number) =>
    req('POST', `/v1/runs/${encodeURIComponent(runId)}/resolve-unknown`, { admission_id, execution_generation }),
  steer: (runId: string, text: string) => req<{ accepted: boolean }>('POST', `/v1/runs/${encodeURIComponent(runId)}/steer`, { input: text }),
  approve: (runId: string, request_id: string, execution_generation: number, choice: 'once' | 'deny') =>
    req('POST', `/v1/runs/${encodeURIComponent(runId)}/approval`, { request_id, execution_generation, choice }),
  clarify: (runId: string, request_id: string, execution_generation: number, answer: string) =>
    req('POST', `/v1/runs/${encodeURIComponent(runId)}/clarify`, { request_id, execution_generation, answer }),

  /**
   * Stream a run's events. Resolves when the stream ends (terminal event or disconnect).
   * Frames are `id: <seq>` + `data: {"event": ...}`; resume with ?last_seq.
   */
  async events(runId: string, lastSeq: number, onEvent: (ev: RunEvent) => void, signal: AbortSignal): Promise<void> {
    const gateway = activeGatewayUrl();
    const url = `${gateway}/v1/runs/${encodeURIComponent(runId)}/events${lastSeq > 0 ? `?last_seq=${lastSeq}` : ''}`;
    const res = await fetch(url, { headers: { ...headers({}, gateway), accept: 'text/event-stream' }, signal });
    if (!res.ok || !res.body) throw new HermesError(res.status, `events ${res.status}`);
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    const emit = (frame: string) => {
      const parsed = parseSseFrame(frame);
      if (!parsed) return;
      const { data, id, name } = parsed;
      let ev: RunEvent;
      try {
        ev = JSON.parse(data) as RunEvent;
      } catch {
        return; // a malformed frame is not a reason to drop the rest of the stream
      }
      if (!ev.event && name) ev.event = name;
      if (ev.seq === undefined && id !== undefined && !Number.isNaN(id)) ev.seq = id;
      // Outside the parse try so handler errors propagate to `consume` for reconnect rather than being swallowed.
      onEvent(ev);
    };
    const drainFrames = () => {
      let sep: number;
      while ((sep = buf.search(/\r?\n\r?\n/)) !== -1) {
        const frame = buf.slice(0, sep);
        buf = buf.slice(sep).replace(/^\r?\n\r?\n/, '');
        emit(frame);
      }
    };
    for (;;) {
      const { value, done } = await reader.read();
      if (done) {
        if (!signal.aborted) {
          buf += dec.decode();
          drainFrames();
          if (buf.trim()) emit(buf);
        }
        break;
      }
      buf += dec.decode(value, { stream: true });
      drainFrames();
    }
  },
};
