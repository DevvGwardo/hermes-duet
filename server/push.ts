import webpush from './webpush';
import type { Settings } from '../shared/types';
import { db, items, kv, settings } from './db';
import { config } from './config';
import { inQuietHours, localParts } from './clock';
import { isExempt, bumpSentDay, shouldPush, type NotifyCategory, type SentDay } from './notify-prefs';
import { presence } from './presence';
import { holdPush, type HeldPush } from './held';
import { askMarks } from './approval';

interface Vapid {
  publicKey: string;
  privateKey: string;
}

function vapid(): Vapid {
  let keys = kv.get<Vapid | null>('vapid', null);
  if (!keys) {
    keys = webpush.generateVAPIDKeys();
    kv.set('vapid', keys);
  }
  return keys;
}

const keys = vapid();
// Apple's push service rejects localhost subjects, so prefer the public URL.
webpush.setVapidDetails(config.publicUrl || 'mailto:hermes-duet@users.noreply.github.com', keys.publicKey, keys.privateKey);

export const publicKey = keys.publicKey;

export function saveSubscription(sub: any, deviceId: string) {
  if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) throw new Error('bad subscription');
  const url = new URL(sub.endpoint);
  if (url.protocol !== 'https:') throw new Error('bad endpoint');
  db.query(
    `INSERT INTO push_subs(endpoint, json, device_id, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET json = excluded.json, device_id = excluded.device_id`,
  ).run(sub.endpoint, JSON.stringify({ endpoint: sub.endpoint, keys: sub.keys }), deviceId, Date.now());
}

export function hasSubscriptions(deviceId?: string) {
  const row = deviceId
    ? db.query<{ n: number }, [string]>('SELECT COUNT(*) n FROM push_subs WHERE device_id = ?').get(deviceId)
    : db.query<{ n: number }, []>('SELECT COUNT(*) n FROM push_subs').get();
  return (row?.n ?? 0) > 0;
}

export interface PushPayload {
  title: string;
  body: string;
  tag?: string;
  url?: string;
  card_id?: string;
  approval?: boolean;
  /** The approval's draft or command is only in the card, so the notification gets no one-tap Approve. */
  must_read?: boolean;
  action_label?: string;
  /** Send even to a device whose app is open and visible. */
  always?: boolean;
  /** Home-screen badge count; filled in from pending cards when omitted. */
  badge?: number;
  /** Set at send time by `askMarks`: this push is about a pending approval or question. */
  ask?: boolean;
  /** Set at send time by `askMarks`: every approval and question still pending, when few enough to fit. */
  open?: string[];
  sent_at?: number;
  /** Which notification preference decides this push; absent means 'system'. */
  category?: NotifyCategory;
  /** The thread this push belongs to, for muted_channels. */
  channel_id?: string;
}

/** One kv value for the day's sent count, reset when the local date moves on. */
const SENT_DAY_KEY = 'push_sent_day';

function sentDay(s: Settings): SentDay {
  const date = localParts(s.timezone).date;
  const stored = kv.get<SentDay | null>(SENT_DAY_KEY, null);
  return stored && stored.date === date ? stored : { date, count: 0 };
}

function releaseSentDay(date: string) {
  const stored = kv.get<SentDay | null>(SENT_DAY_KEY, null);
  if (!stored || stored.date !== date || stored.count <= 0) return;
  kv.set(SENT_DAY_KEY, { date, count: stored.count - 1 });
}

export async function notify(p: PushPayload, opts: { ignoreQuiet?: boolean; ignorePrefs?: boolean } = {}): Promise<number> {
  const s = settings.get();
  const category = p.category ?? 'system';
  const exempt = isExempt(category);
  const day = sentDay(s);
  if (!opts.ignorePrefs) {
    const decision = shouldPush({ category, settings: s, channelId: p.channel_id, todayCount: day.count });
    if (!decision.send) {
      // Dropped here, before quiet hours would hold it: a muted or capped push must never come back later as a
      // "While you were away" surprise, and it is not recorded as sent.
      console.log(`[push] held back (${decision.reason ?? 'by preferences'})`);
      return 0;
    }
  }
  if (!opts.ignoreQuiet && inQuietHours(s)) {
    // Held, not dropped: the scheduler sends one "While you were away" push for what is still worth it once
    // quiet hours end.
    kv.set('push_held', holdPush(kv.get<HeldPush[]>('push_held', []), p, Date.now()));
    return 0;
  }
  // A device looking at the thread already sees this, so it gets no push at all. The service worker
  // must show every push it receives (iOS revokes subscriptions that push silently).
  const subs = db
    .query<{ endpoint: string; json: string; device_id: string | null }, []>('SELECT endpoint, json, device_id FROM push_subs')
    .all()
    .filter((s) => p.always || !s.device_id || !presence.visible(s.device_id));
  if (!subs.length) return 0;
  // Computed here, after the quiet-hours hold, so a held push released later carries the list as of its sending.
  const pending = items.pendingCards();
  p = { ...p, badge: p.badge ?? pending.length, ...askMarks(p, pending, Date.now()) };
  // Reserve a daily slot synchronously before awaiting network I/O so concurrent calls cannot race past the cap.
  const reservedDate = !opts.ignorePrefs && !exempt ? day.date : null;
  if (reservedDate) kv.set(SENT_DAY_KEY, bumpSentDay(day, reservedDate));
  let sent = 0;
  try {
    await Promise.all(
      subs.map(async (s) => {
        try {
          await webpush.sendNotification(JSON.parse(s.json), JSON.stringify(p), { TTL: 6 * 3600, urgency: p.approval ? 'high' : 'normal' });
          sent++;
        } catch (e: any) {
          if (e?.statusCode === 404 || e?.statusCode === 410) db.query('DELETE FROM push_subs WHERE endpoint = ?').run(s.endpoint);
          else console.warn('[push] send failed', e?.statusCode ?? '', e?.body ?? e?.message);
        }
      }),
    );
  } finally {
    // Only a push that actually reached a device spends the daily budget; suppressed and held pushes never get here,
    // and approvals/questions are exempt from the cap.
    if (reservedDate && sent === 0) releaseSentDay(reservedDate);
  }
  return sent;
}
