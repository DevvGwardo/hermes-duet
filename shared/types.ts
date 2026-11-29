// Shared between the server and the web app. Keep this file dependency-free.

export type ItemKind = 'user' | 'assistant' | 'card' | 'activity' | 'system';

export type CardType =
  | 'approval' // "Needs your OK": Approve / Not now
  | 'payment' // "Check before I spend": itemized spend approval, optionally paid with a single-use card
  | 'choice' // a question with fixed options
  | 'brief' // morning brief / check-in digest
  | 'checklist'
  | 'metrics'
  | 'file'
  | 'note'
  | 'handover'; // a background task finished: result, files, follow-ups

export type CardStatus = 'pending' | 'approved' | 'declined' | 'answered' | 'expired' | 'info';

/**
 * Where a claim, number or summary came from. The server checks local ids exist and the client renders a chip or
 * link, so provenance is part of the record instead of a sentence in prose.
 */
export interface Source {
  kind: 'item' | 'task' | 'file' | 'page' | 'url' | 'connector' | 'other';
  /** item/task/file/page id, when the source is one of ours. */
  id?: string;
  /** Absolute http(s) URL for a web source. */
  url?: string;
  /** What to show on the chip, e.g. "Dana's email, 9:12 AM". */
  label: string;
  /** Short verbatim excerpt backing the claim. */
  quote?: string;
}

export interface BriefEntry {
  title: string;
  detail?: string;
  priority?: 'high' | 'medium' | 'low';
  /** Optional one-tap follow-up; tapping sends this text as a user message (unless the entry has a draft). */
  action_label?: string;
  action_message?: string;
  /** Markdown the agent already prepared for this decision (a reply, a plan); shown collapsed under the entry. */
  draft?: string;
  /** The user tapped the entry's chip: `draft` went back to the agent as is, or `action_message` was sent. */
  used?: boolean;
  /** When the user tapped "Skip": it doesn't need them. Later check-ins and briefs are told not to raise it again. */
  skipped_at?: number;
  /** The entry is about a standing page: its version when the brief was posted, opened by tapping "Open page". */
  file_id?: string;
  /** Where the claim came from: the email, file, page or URL this entry is based on. */
  sources?: Source[];
}

/** Something the agent is keeping an eye on that doesn't need a decision; listed muted under a brief, never pushed. */
export interface WatchEntry {
  title: string;
  detail?: string;
  /** Same as BriefEntry.file_id: a line about a standing page opens it. */
  file_id?: string;
  /** Where the claim came from. */
  sources?: Source[];
}

/** A one-tap next step; tapping sends `message` to the main thread as the user. */
export interface FollowUp {
  label: string;
  message: string;
  /** Set on the handover card once tapped, so the chip stays spent across reloads and devices. */
  used?: boolean;
}

export interface ChecklistEntry {
  text: string;
  done?: boolean;
}

export interface MetricEntry {
  label: string;
  value: string;
  delta?: string;
  tone?: 'good' | 'bad' | 'neutral';
}

/** One line of a payment card's receipt. `price_cents` is the unit price. */
export interface PaymentItem {
  title: string;
  price_cents: number;
  quantity?: number;
}

export interface CardData {
  type: CardType;
  title: string;
  body?: string; // markdown
  status: CardStatus;
  /** approval: verb shown on the primary button, e.g. "Send", "Pay $640". */
  action_label?: string;
  /** approval: the exact text the agent will send; editable on the pending card. */
  draft?: string;
  /** approval: the user changed `draft` before approving, so `draft` now holds their version. */
  edited?: boolean;
  /** approval: what kind of action this is, so the card can show destination and every recipient. */
  action?: 'send_email' | 'send_message' | 'post' | 'delete' | 'sign' | 'pay' | 'other';
  /** approval: where it happens: a host ("mail.google.com"), an app, or a channel ("#general"). */
  destination?: string;
  /** approval: exactly who receives it. Required for send actions. */
  recipients?: string[];
  /** approval: the outbound text when it differs from `draft`; `draft` stays the editable version. */
  content?: string;
  /** approval: the page the action happens on, when there is one. */
  url?: string;
  /** Set when the outbound scan found something that should not leave the machine; shown on the card. */
  scan_warning?: string;
  /** Where the card's claims came from. */
  sources?: Source[];
  options?: string[]; // choice
  entries?: BriefEntry[]; // brief: decisions, ranked high to low
  watching?: WatchEntry[]; // brief
  checklist?: ChecklistEntry[]; // checklist
  metrics?: MetricEntry[]; // metrics
  file_id?: string; // file
  file_ids?: string[]; // handover
  follow_ups?: FollowUp[]; // handover
  /** handover: the task failed or stopped; `body` is the reason. */
  failed?: boolean;
  /** handover: set when the user tapped "Mark done" on this card; the task's own `confirmed_at` is the record. */
  confirmed_at?: number;
  /** failed handover: the task's instructions were kept, so "Try again" can restart it. */
  retry?: boolean;
  decision?: string; // what the user picked
  decided_at?: number;
  /** A decision the agent never received: the card is pending again and this says why, so it can be re-tapped. */
  error?: string;
  task_id?: string;
  updated_label?: string; // e.g. "Updated 5:48 AM"
  /** "Pick it back up?" card offered after Hermes dropped a run mid-flight. */
  resume?: boolean;
  /** "Run it now?" card left by a morning brief that failed; answering it needs no agent turn. */
  rerun?: 'brief';
  /** note: posted by the agent's `notify`, so the push has a card to open and a quiet-hours hold has one to keep. */
  alert?: boolean;
  /** Agent session that receives the decision (Duet-tool cards). */
  session_id?: string;
  /** Channel the card belongs to; the thread shows only its channel's items. */
  channel_id?: string;
  // ---- payment cards ----
  merchant?: string;
  /** Total the user is approving, in the currency's minor unit (cents). */
  amount_cents?: number;
  currency?: string;
  /** The exact page the checkout is on. A single-use card is only typed into this merchant's host. */
  merchant_url?: string;
  /** Host derived from merchant_url; what the browser must still be on immediately before the card is filled. */
  merchant_host?: string;
  /** The hard ceiling the total was checked against (config.maxTransactionCents). */
  cap_cents?: number;
  /** Provider promised when the payment card was posted; settlement must not silently downgrade it. */
  card_provider?: 'privacy' | 'stripe' | 'revolut' | 'generic' | null;
  line_items?: PaymentItem[];
  /** Set when a single-use virtual card was issued for this payment. Never the card itself: only how it ended. */
  card_summary?: string;
  /** Set when the card details were typed into the agent's live browser instead of being handed to the model. */
  card_filled?: boolean;
  /** Set when this approval was auto-approved by a matching "Don't ask again" trust rule. */
  trust_rule_id?: string;
  /** Set when the card mirrors a Hermes-native approval/clarify prompt on a live run. */
  hermes?: { kind: 'approval' | 'clarify'; run_id: string; request_id: string; generation: number };
}

/** A file the user handed over from the composer: a camera photo, a document, or a voice memo. */
export interface Attachment {
  id: string;
  name: string;
  mime: string;
  size: number;
  /** images and PDFs are shown in the thread; audio is playable in place. */
  kind: 'image' | 'audio' | 'file';
  created_at: number;
}

export function attachmentKind(mime: string): Attachment['kind'] {
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('audio/')) return 'audio';
  return 'file';
}

export interface ToolStep {
  id: string;
  name: string;
  label?: string;
  status: 'running' | 'done' | 'error';
  started_at: number;
  ended_at?: number;
}

export interface ActivityData {
  run_id: string;
  status: 'running' | 'done' | 'error' | 'stopped';
  steps: ToolStep[];
  summary?: string;
  error?: string;
}

export interface Item {
  id: string;
  kind: ItemKind;
  created_at: number;
  updated_at: number;
  run_id?: string | null;
  task_id?: string | null;
  /** Which topic channel this belongs to; absent means the general channel. */
  channel_id?: string;
  text?: string; // user / assistant / system
  streaming?: boolean;
  card?: CardData;
  activity?: ActivityData;
  attachments?: Attachment[];
}

/** A topic thread. Each one runs its own Hermes session but shares the agent's memory across the install. */
export interface Channel {
  id: string;
  name: string;
  slug: string;
  topic?: string | null;
  /** Standing instructions for this channel, injected into the agent's context before the topic line. */
  instructions?: string | null;
  /** Optional group name for the channel strip ("Work", "Home"); absent or null means ungrouped. */
  group?: string | null;
  /** A repository this channel works in: "owner/name" or an http(s) GitHub URL. */
  repo?: string | null;
  /** Optional whitelist of Duet MCP tool names allowed in this channel; null/absent means all tools allowed. */
  allowed_tools?: string[] | null;
  /** The Hermes session this channel talks to. */
  session_id: string;
  /** Last time the user opened it here, for the unread dot. */
  seen_at?: number | null;
  /** Newest item in it, filled in when the channel list is read. */
  last_at?: number | null;
  /** Epoch ms when the channel was archived, or null while active. */
  archived_at?: number | null;
  archived?: boolean;
  created_at: number;
  updated_at: number;
}

/** One hit from the full-text index: a thread item, a task, a delivered file or a standing page. */
export interface SearchHit {
  kind: 'item' | 'task' | 'file' | 'page';
  /** Item id for thread hits, otherwise the record's id. */
  id: string;
  /** Card or message title; the first line for plain messages. */
  title: string;
  /** Plain-text excerpt with the matched terms in it (the client marks them up). */
  snippet: string;
  channel_id?: string;
  created_at: number;
}

/** A native integration the agent can use on this machine. */
export interface Connector {
  id: string;
  name: string;
  kind: 'reminders' | 'calendar' | 'mail' | 'webhook' | 'folder';
  status: 'active' | 'needs_auth' | 'missing' | 'unsupported';
  detail: string;
  /** The command or setting that turns it on, when it isn't. */
  hint?: string;
}

/**
 * A read-only "what to connect next" card. The app never installs or authorizes anything: the hint is
 * guidance the user follows by hand.
 */
export interface ConnectorSuggestion {
  id: string;
  title: string;
  detail: string;
  hint?: string;
}

export type TaskStatus = 'queued' | 'running' | 'waiting' | 'done' | 'failed' | 'cancelled';

/** When a user-defined routine runs. Times are local wall-clock "HH:MM". */
export type RoutineSchedule =
  | { kind: 'daily'; time: string }
  | { kind: 'weekly'; time: string; weekdays: number[] } // 0 Sunday .. 6 Saturday
  | { kind: 'interval'; every_minutes: number };

/** A recurring job the user created in plain language, run as a background task. */
export interface Routine {
  id: string;
  title: string;
  /** Self-contained instructions for the task it starts. */
  prompt: string;
  schedule: RoutineSchedule;
  /** Which channel its task and handover belong to; absent means general. */
  channel_id?: string;
  enabled: boolean;
  last_run?: number;
  last_result?: string;
  last_task_id?: string;
  /** Next due time in epoch ms, kept in sync by the scheduler and every edit. */
  next_run?: number;
  created_at: number;
  updated_at: number;
}

export interface TaskStep {
  text: string;
  done?: boolean;
}

export interface Task {
  id: string;
  title: string;
  status: TaskStatus;
  progress?: string;
  steps: TaskStep[];
  result?: string;
  /** Up to three next steps the task suggests; shown on its handover card. */
  follow_ups?: FollowUp[];
  /** The thread card that handed this task's result over, once it finished. */
  handover_id?: string;
  /** What the task was started with, kept so a failed task can be tried again as-is. */
  instructions?: string;
  /** Set when "Try again" restarted it; files from earlier attempts stay off the new handover card. */
  retried_at?: number;
  /** A standing page's scheduled refresh: the file it delivers becomes the page's current version. */
  page_id?: string;
  /** The user-defined routine that started this task, so its result can flow back to the routine. */
  routine_id?: string;
  /** Which channel to hand the result back in; absent means general. */
  channel_id?: string;
  /** Page refresh only: the agent's one line on what changed since the previous version. */
  changed?: string;
  /** Where the task's result came from (files, pages, items, URLs). */
  sources?: Source[];
  /** When the agent reported it finished. Still "looks done": only `confirmed_at` is the user's completion. */
  agent_done_at?: number;
  /** When the user tapped Done. The real completion; never set by the agent. */
  confirmed_at?: number;
  created_at: number;
  updated_at: number;
  background: boolean;
}

/** A standing artifact the user checks every morning; rebuilt by a background task before each brief. */
export interface Page {
  id: string;
  title: string;
  /** Self-contained rebuild instructions the agent wrote with save_page: sources, layout, what to compare. */
  instructions: string;
  /** The current version; each refresh that delivers the same kind of file replaces it. */
  file_id: string;
  /** Local date ("YYYY-MM-DD") of the last scheduled refresh, so each day refreshes once. */
  refreshed_on?: string;
  /** When a new version last arrived. */
  refreshed_at?: number;
  /** The latest refresh task and how it went (`last_ok` is false when it failed or delivered no new version). */
  task_id?: string;
  last_ok?: boolean;
  last_result?: string;
  /** What changed since the previous version, from the latest successful refresh; cleared when a refresh fails. */
  changed?: string;
  created_at: number;
  updated_at: number;
}

export interface FileEntry {
  id: string;
  title: string;
  name: string;
  mime: string;
  size: number;
  task_id?: string | null;
  /** Set when this file became a version of that standing page; lists show only a page's newest version. */
  page_id?: string;
  /** Set when the user edited this deliverable: the earlier file this replaced. Newest version wins in lists. */
  version_of?: string;
  created_at: number;
}

export interface Settings {
  brief_enabled: boolean;
  brief_time: string; // "HH:MM" local
  checkins: 'off' | '3x' | 'hourly';
  quiet_start: string; // "HH:MM"
  quiet_end: string;
  timezone: string;
  /** Which task pushes to send: every finish, only failures, or none. Approvals always push. */
  notify_tasks?: 'all' | 'failures' | 'off';
  /** Agent `notify` pushes. */
  notify_agent?: boolean;
  /** Channels whose pushes are muted; their cards still post in the thread. */
  muted_channels?: string[];
  /** Soft daily push cap, approvals excluded; 0 or absent means no cap. */
  max_pushes_per_day?: number;
  /** Playback speed multiplier for spoken briefs ("Listen"). */
  tts_speed?: number;
  /** Preferred TTS voice override (empty uses the host default). */
  tts_voice?: string;
}

/** A scoped "Don't ask again" trust exception for low-risk repetitive actions (never money, send, post, delete, sign, or hard-blocked categories). */
export interface TrustRule {
  id: string;
  label: string;
  action: 'other';
  destination?: string;
  title_pattern: string;
  channel_id?: string | null;
  created_at: number;
}

/** An outbound thread or request awaiting someone else's reply so it surfaces if it goes quiet. */
export interface TrackedFollowUp {
  id: string;
  title: string;
  recipient?: string;
  destination?: string;
  channel_id?: string | null;
  source_item_id?: string;
  due_at: number;
  status: 'open' | 'resolved' | 'dismissed';
  notes?: string;
  created_at: number;
  updated_at: number;
  resolved_at?: number;
}

/** A saved Hermes gateway / machine profile for switching between computers. */
export interface GatewayProfile {
  id: string;
  name: string;
  url: string;
  is_default?: boolean;
}

export interface AgentState {
  busy: boolean;
  current_run?: { id: string; kind: string; started_at: number } | null;
  queued: number;
  hermes: 'ok' | 'down' | 'unknown';
  background_running: number;
}

/**
 * The context file the agent starts every turn with, editable from Settings ("memory"). The server only ever
 * touches its configured path, so `path` is informational; the API takes no path of its own.
 */
export interface MemoryState {
  /** The configured context file (context.local.md unless DUET_CONTEXT_FILE says otherwise). */
  path: string;
  /** Its current content; '' when it is missing or empty. */
  text: string;
  /** Server-side cap on `text`, in UTF-8 bytes. */
  max_bytes: number;
}

/** What the agent already has before the first message ("What I can see"). Names only, never config values. */
export interface Capabilities {
  /** One short label per source line in the context file; empty when there is no context file. */
  context: string[];
  /** Installed Hermes skills, counted per category (largest first). `skills_from` says where the list came from. */
  skills: { total: number; categories: { name: string; count: number }[] };
  skills_from: 'hermes' | 'files' | 'none';
  /** Labels of the toolsets enabled for the API server, or null when Hermes didn't answer. */
  toolsets: string[] | null;
  /** MCP server names from the Hermes config (the Duet tools themselves are left out). */
  apps: string[];
  checked_at: number;
}

export interface Snapshot {
  /** Last server event sequence included in this snapshot; SSE replays everything after it. */
  event_seq?: number;
  items: Item[];
  has_more: boolean;
  /** Every pending card, including ones older than the `items` page. */
  pending: Item[];
  tasks: Task[];
  /** Whether older finished tasks exist beyond the snapshot window. */
  has_more_tasks?: boolean;
  /** User-defined recurring routines, when the routines feature is enabled. */
  routines?: Routine[];
  files: FileEntry[];
  /** Whether older deliverables exist beyond the snapshot window. */
  has_more_files?: boolean;
  pages: Page[];
  /** Topic channels, newest activity last. The app opens the general one first. */
  channels: Channel[];
  trust_rules?: TrustRule[];
  follow_ups?: TrackedFollowUp[];
  gateways?: { profiles: GatewayProfile[]; active_id: string };
  settings: Settings;
  agent: AgentState;
  push_enabled: boolean;
}

export type ServerEvent =
  | { type: 'item'; item: Item }
  | { type: 'delta'; item_id: string; text: string }
  | { type: 'task'; task: Task }
  | { type: 'routine'; routine: Routine }
  | { type: 'routine_removed'; id: string }
  | { type: 'file'; file: FileEntry }
  | { type: 'page'; page: Page }
  | { type: 'page_removed'; id: string }
  | { type: 'channel'; channel: Channel }
  | { type: 'channel_removed'; id: string }
  | { type: 'trust_rule'; rule: TrustRule }
  | { type: 'trust_rule_removed'; id: string }
  | { type: 'followup'; followup: TrackedFollowUp }
  | { type: 'followup_removed'; id: string }
  | { type: 'gateways'; gateways: { profiles: GatewayProfile[]; active_id: string } }
  | { type: 'agent'; agent: AgentState }
  | { type: 'settings'; settings: Settings }
  | { type: 'hello'; at: number };
