import { useSyncExternalStore } from 'react';
import { trackPending } from '../../shared/pending';
import type {
  AgentState,
  Channel,
  FileEntry,
  GatewayProfile,
  Item,
  Page,
  Routine,
  ServerEvent,
  Settings,
  Snapshot,
  Task,
  TrackedFollowUp,
  TrustRule,
} from '../../shared/types';

interface State {
  ready: boolean;
  authed: boolean | null; // null = unknown yet
  connected: boolean;
  items: Item[];
  /** Whether the channel has unloaded older history, keyed by channel id ('' = no channels at all). */
  hasMoreBy: Record<string, boolean>;
  /** Cards waiting on the user, from the server, not filtered from the loaded `items` page. */
  pending: Item[];
  tasks: Task[];
  hasMoreTasks: boolean;
  /** User-defined recurring routines, soonest next run first. */
  routines: Routine[];
  files: FileEntry[];
  hasMoreFiles: boolean;
  /** Standing pages, pinned at the top of Make. */
  pages: Page[];
  /** Topic channels, newest activity first. */
  channels: Channel[];
  /** The channel the Chat tab is showing; null until the snapshot lands. */
  channelId: string | null;
  /** Per-channel initial/retry page fetch status. */
  channelLoading: Record<string, boolean>;
  channelError: Record<string, string | null>;
  trustRules: TrustRule[];
  followUps: TrackedFollowUp[];
  gateways: { profiles: GatewayProfile[]; active_id: string };
  settings: Settings | null;
  agent: AgentState;
  pushEnabled: boolean;
}

const initialAgent: AgentState = { busy: false, current_run: null, queued: 0, hermes: 'unknown', background_running: 0 };

let state: State = {
  ready: false,
  authed: null,
  connected: false,
  items: [],
  hasMoreBy: {},
  pending: [],
  tasks: [],
  hasMoreTasks: false,
  routines: [],
  files: [],
  hasMoreFiles: false,
  pages: [],
  channels: [],
  channelId: null,
  channelLoading: {},
  channelError: {},
  trustRules: [],
  followUps: [],
  gateways: { profiles: [], active_id: 'gw-default' },
  settings: null,
  agent: initialAgent,
  pushEnabled: false,
};

const listeners = new Set<() => void>();

export function getState() {
  return state;
}

export function setState(patch: Partial<State> | ((s: State) => Partial<State>)) {
  const next = typeof patch === 'function' ? patch(state) : patch;
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

export function useStore<T>(select: (s: State) => T): T {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => select(state),
  );
}

function upsert<T extends { id: string }>(list: T[], value: T, sort?: (a: T, b: T) => number): T[] {
  const i = list.findIndex((x) => x.id === value.id);
  const next = i === -1 ? [...list, value] : list.map((x, j) => (j === i ? value : x));
  return sort ? next.sort(sort) : next;
}

const byCreated = (a: { created_at: number }, b: { created_at: number }) => a.created_at - b.created_at;
const byCreatedDesc = (a: { created_at: number }, b: { created_at: number }) => b.created_at - a.created_at;
const byUpdatedDesc = (a: { updated_at: number }, b: { updated_at: number }) => b.updated_at - a.updated_at;
/** Soonest next run first; a routine with no next run (paused before its first save) sorts last. */
const byNextRun = (a: Routine, b: Routine) => (a.next_run ?? Infinity) - (b.next_run ?? Infinity);
const byFollowUpDue = (a: TrackedFollowUp, b: TrackedFollowUp) => {
  if (a.status === 'open' && b.status !== 'open') return -1;
  if (a.status !== 'open' && b.status === 'open') return 1;
  return a.due_at - b.due_at || b.created_at - a.created_at;
};

export function applySnapshot(s: Snapshot) {
  setState((current) => {
    const channels = s.channels ?? [];
    // Keep the channel the user is reading across a reconnect; fall back to general when it was archived.
    const channelId = current.channelId && channels.some((c) => c.id === current.channelId) ? current.channelId : (channels[0]?.id ?? null);
    // The snapshot's page is the newest of the whole install: its has_more is the only signal, and it
    // applies to every channel conservatively (a channel with a full history loaded is corrected by
    // its own first page fetch, which reports the channel's real has_more). A channelless install
    // pages under the '' key.
    const hasMoreBy: Record<string, boolean> = {};
    for (const c of channels) hasMoreBy[c.id] = s.has_more;
    if (!channels.length) hasMoreBy[''] = s.has_more;
    const itemIds = new Set(s.items.map((i) => i.id));
    const taskIds = new Set(s.tasks.map((t) => t.id));
    const fileIds = new Set(s.files.map((f) => f.id));
    return {
      ready: true,
      authed: true,
      items: [...s.items, ...current.items.filter((i) => !itemIds.has(i.id))].sort(byCreated),
      hasMoreBy,
      pending: s.pending,
      tasks: [...s.tasks, ...current.tasks.filter((t) => !taskIds.has(t.id))].sort(byUpdatedDesc),
      hasMoreTasks: !!s.has_more_tasks,
      routines: (s.routines ?? []).sort(byNextRun),
      files: [...s.files, ...current.files.filter((f) => !fileIds.has(f.id))].sort(byCreatedDesc),
      hasMoreFiles: !!s.has_more_files,
      pages: s.pages ?? [],
      channels,
      channelId,
      channelLoading: {},
      channelError: {},
      trustRules: (s.trust_rules ?? []).sort((a, b) => b.created_at - a.created_at),
      followUps: (s.follow_ups ?? []).sort(byFollowUpDue),
      gateways: s.gateways ?? { profiles: [], active_id: 'gw-default' },
      settings: s.settings,
      agent: s.agent,
      pushEnabled: s.push_enabled,
    };
  });
}

export function appendOlderTasks(older: Task[], hasMore: boolean) {
  setState((s) => {
    const seen = new Set(s.tasks.map((t) => t.id));
    return { tasks: [...s.tasks, ...older.filter((o) => !seen.has(o.id))].sort(byUpdatedDesc), hasMoreTasks: hasMore };
  });
}

/** The paging key for the thread the Chat tab is showing ('' when there are no channels). */
const pagingKey = (s: State) => s.channelId ?? '';

/** Whether the channel being read still has unloaded older history. */
export function hasMoreFor(s: State): boolean {
  return s.hasMoreBy[pagingKey(s)] ?? false;
}

/** Switch the Chat tab's channel; the thread renders only that channel's items. */
export function setChannel(id: string) {
  setState({ channelId: id });
}

/** Items the Chat tab should show: everything in the chosen channel, oldest first. */
export function channelItems(s: State): Item[] {
  if (!s.channelId) return s.items;
  return s.items.filter((i) => (i.channel_id ?? s.channels[0]?.id) === s.channelId);
}

export function prependItems(older: Item[], channelId: string, hasMore: boolean) {
  setState((s) => {
    const seen = new Set(s.items.map((i) => i.id));
    return { items: [...older.filter((o) => !seen.has(o.id)), ...s.items].sort(byCreated), hasMoreBy: { ...s.hasMoreBy, [channelId]: hasMore } };
  });
}

/** Record a channel page's has_more (openChannel) without folding items twice. */
export function setChannelMore(channelId: string, hasMore: boolean) {
  setState((s) => ({ hasMoreBy: { ...s.hasMoreBy, [channelId]: hasMore } }));
}

/** Fold a freshly fetched channel page into the loaded items, leaving everything else alone. */
export function mergeItems(page: Item[]) {
  setState((s) => {
    const incoming = new Set(page.map((p) => p.id));
    return { items: [...s.items.filter((i) => !incoming.has(i.id)), ...page].sort(byCreated) };
  });
}

export function appendOlderFiles(older: FileEntry[], hasMore: boolean) {
  setState((s) => {
    const seen = new Set(s.files.map((f) => f.id));
    return { files: [...s.files, ...older.filter((f) => !seen.has(f.id))], hasMoreFiles: hasMore };
  });
}

export function applyEvent(ev: ServerEvent) {
  switch (ev.type) {
    case 'item':
      setState((s) => {
        // A new message also moves the channel's unread marker: without this the strip's dot only ever
        // refreshed on reconnect, because the server sends items, not channel rows, on every turn.
        const at = ev.item.created_at;
        const inId = ev.item.channel_id ?? s.channels[0]?.id;
        return {
          items: upsert(s.items, ev.item, byCreated),
          pending: trackPending(s.pending, ev.item),
          channels: inId ? s.channels.map((c) => (c.id === inId ? { ...c, last_at: Math.max(c.last_at ?? 0, at) } : c)) : s.channels,
        };
      });
      break;
    case 'delta':
      setState((s) => ({
        items: s.items.map((i) => (i.id === ev.item_id ? { ...i, text: (i.text ?? '') + ev.text } : i)),
      }));
      break;
    case 'task':
      setState((s) => ({ tasks: upsert(s.tasks, ev.task, byUpdatedDesc) }));
      break;
    case 'routine':
      setState((s) => ({ routines: upsert(s.routines, ev.routine, byNextRun) }));
      break;
    case 'routine_removed':
      setState((s) => ({ routines: s.routines.filter((r) => r.id !== ev.id) }));
      break;
    case 'file':
      // A known file is updated in place (save_page marks one as a page version), so newest-first order holds.
      setState((s) => ({
        files: s.files.some((f) => f.id === ev.file.id) ? s.files.map((f) => (f.id === ev.file.id ? ev.file : f)) : [ev.file, ...s.files],
      }));
      break;
    case 'page':
      setState((s) => ({ pages: upsert(s.pages, ev.page, byCreated) }));
      break;
    case 'page_removed':
      setState((s) => ({ pages: s.pages.filter((p) => p.id !== ev.id) }));
      break;
    case 'channel': {
      // A new channel joins the strip; an edited channel updates in place; general always stays first.
      setState((s) => {
        const exists = s.channels.some((c) => c.id === ev.channel.id);
        const list = exists
          ? s.channels.map((c) => (c.id === ev.channel.id ? ev.channel : c))
          : [ev.channel, ...s.channels];
        const general = list.find((c) => c.slug === 'general');
        const rest = list.filter((c) => c.slug !== 'general');
        return { channels: general ? [general, ...rest] : list, channelId: s.channelId ?? ev.channel.id };
      });
      break;
    }
    case 'channel_removed':
      setState((s) => {
        const channels = s.channels.filter((c) => c.id !== ev.id);
        return { channels, channelId: s.channelId === ev.id ? (channels[0]?.id ?? null) : s.channelId };
      });
      break;
    case 'trust_rule':
      setState((s) => ({ trustRules: upsert(s.trustRules, ev.rule, (a, b) => b.created_at - a.created_at) }));
      break;
    case 'trust_rule_removed':
      setState((s) => ({ trustRules: s.trustRules.filter((r) => r.id !== ev.id) }));
      break;
    case 'followup':
      setState((s) => ({ followUps: upsert(s.followUps, ev.followup, byFollowUpDue) }));
      break;
    case 'followup_removed':
      setState((s) => ({ followUps: s.followUps.filter((f) => f.id !== ev.id) }));
      break;
    case 'gateways':
      setState({ gateways: ev.gateways });
      break;
    case 'agent':
      setState({ agent: ev.agent });
      break;
    case 'settings':
      setState({ settings: ev.settings });
      break;
    case 'hello':
      break;
  }
}
