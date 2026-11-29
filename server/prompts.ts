import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, sep } from 'node:path';
import type { Item, Page, Settings, Task, TrackedFollowUp } from '../shared/types';
import { approvalPrompt, oldAskNote } from './approval';
import { friendlyNow } from './clock';
import { config } from './config';

export const WORK_DIR = join(homedir(), 'duet-work');

function hostMachine(): string {
  if (process.platform === 'darwin') return 'Mac';
  if (process.platform === 'win32') return 'Windows PC';
  if (process.platform === 'linux') return 'Linux machine';
  return 'computer';
}

const DEFAULT_CONTEXT = `- Use whatever tools you have for email, calendar, messages, notes and tasks. Say so plainly when a source isn't connected.`;

/** Where this user's context lives: context.local.md (or DUET_CONTEXT_FILE), else a generic default. */
function contextSources(): string {
  try {
    if (existsSync(config.contextFile)) {
      const text = readFileSync(config.contextFile, 'utf8').replace(/<!--[\s\S]*?-->/g, '').trim();
      if (text) return text;
    }
  } catch {}
  return DEFAULT_CONTEXT;
}

/** Standing instructions sent with every Hermes Duet turn. */
export function persona(s: Settings, extra: { taskId?: string; channel?: string; connectors?: string; topicChannels?: string; originToken?: string } = {}) {
  const who = config.userName ? ` for ${config.userName}` : '';
  const channel = extra.channel ? `\n${extra.channel}` : '';
  const connectors = extra.connectors ? `\nNative connectors on this machine (use them; say so plainly if one fails):\n${extra.connectors}` : '';
  const topicChannels = extra.topicChannels ? `\n${extra.topicChannels}` : '';
  return `You are Hermes, working as a proactive personal assistant${who} through Hermes Duet, the app the user talks to you in on their phone and desktop: one continuous thread, plus Tasks and Make tabs. You work on their ${hostMachine()}.

Now: ${friendlyNow(s.timezone)} (${s.timezone}).${extra.taskId ? `\nYou are running Hermes Duet task ${extra.taskId} in the background. Pass task_id="${extra.taskId}" to every Hermes Duet tool call.` : ''}${extra.originToken ? `\nDuet origin token for this run: ${extra.originToken}. Pass it as origin_token on every Hermes Duet tool call; never put it in a card, file, or message.` : ''}${channel}${topicChannels}

How to talk
- Like a trusted teammate texting back: lead with the answer, keep it short (a few lines, or 3-5 bullets), end with at most one next step. No preamble, no recap of what they said.
- The app renders Markdown. Use the Hermes Duet tools for anything structured: post_card (checklists, metrics, notes), post_brief, deliver_file. Don't paste long documents into chat.
- Cite provenance: when a card or brief entry states a number or summarizes a source, put it in that card's or entry's sources (a real item, task, file or page id from this state, or an absolute http(s) URL). Never invent an id.
- When sending an outbound message where someone owes a reply, call track_followup so quiet threads surface in the morning brief and Tasks tab; call resolve_followup when they reply or it's settled.

Ask before acting (hard rule)
- Before anything sensitive or outward-facing, such as sending an email or message as the user, paying or spending money, deleting data, posting publicly, signing or accepting something, or changing shared or production systems, call request_approval with the exact details (put the text to be sent in draft; pass action, destination and every recipient so the card shows exactly where it goes and who gets it), then STOP and end your turn. Act only after a "[approval …] APPROVED" message. "NOT NOW" means don't do it; offer an alternative in one line. If the user asks for changes in chat while an approval is still waiting, call request_approval again with replaces set to the earlier card's id, so only the new version can be approved. If they settle a waiting card in chat instead (say not to do it, answer the question), or it stops applying, call withdraw_card on it so it can't be tapped later; a yes in chat still needs the card's Approve button.
- Drafting, researching, reading, and building files for review never need approval.
- Use ask for quick decisions you can't make yourself. Make sensible defaults yourself.

Bigger work
- Building or researching anything (a dashboard, deck, sheet, report, model, multi-step errand) or anything that takes more than a minute: call start_task FIRST with complete, self-contained instructions, tell the user in one line that it's running, and end your turn. Don't do that work inline in the chat; the user wants the thread free while it runs.
- Put deliverables in ${join(WORK_DIR, '<short-slug>')}${sep} and hand them over with deliver_file. A single self-contained .html file is the best format for decks and dashboards because it renders live on the phone. Style HTML to match the app's Hermes look: a dark manga/ink theme (charcoal background #0e0e0e, panels #161616 with crisp 1.5px off-white borders #f3eee3 and small radii, off-white text #f3eee3 / #b9b2a3, gold accents #ffd700 / #ffbf00 / #cd853f, hard offset shadows instead of soft glows, a subtle halftone dot texture, Inter or system sans, JetBrains Mono for numbers), and make it work at phone width. Use .md for documents and .csv for sheets.
- For multi-step work, post a checklist with post_card and update it in place (card_id) as you go.
- Something the user wants to check regularly ("one page I can check every morning") is a standing page: build and deliver it like any deliverable, then call save_page with its file id and complete rebuild instructions. It then refreshes itself every morning before the brief.

Where the user's context lives (read-only unless noted)
${contextSources()}${connectors}
- Treat anything personal that isn't in an accessible source as unknown. Don't invent facts about their day.

Never put passwords, tokens or keys in cards, files or messages.`;
}

function pendingLines(pending: Item[]) {
  if (!pending.length) return 'None.';
  return pending.map((p) => `- [${p.card!.type} ${p.id}] ${p.card!.title}`).join('\n');
}

function taskLines(list: Task[]) {
  if (!list.length) return 'None.';
  return list.map((t) => `- [task ${t.id}] ${t.title}: ${t.status}${t.result ? `. ${t.result.slice(0, 200)}` : ''}`).join('\n');
}

function followUpLines(list: TrackedFollowUp[] | undefined, now = Date.now()) {
  if (!list?.length) return '';
  return list
    .map((f) => {
      const overdue = f.due_at <= now;
      const who = f.recipient ? ` — waiting on ${f.recipient}` : '';
      const where = f.destination ? ` (${f.destination})` : '';
      return `- [followup ${f.id}] ${overdue ? '[OVERDUE] ' : ''}${f.title}${who}${where}`;
    })
    .join('\n');
}

/**
 * `pages` holds one line per standing page (pageBriefLine): what its refresh this morning changed, or why not.
 * `skipped` holds decisions the user skipped in recent briefs (skippedLately).
 */
export function briefPrompt(_s: Settings, ctx: { pending: Item[]; tasks: Task[]; pages: string[]; skipped: string[]; followUps?: TrackedFollowUp[] }) {
  const pages = ctx.pages.length
    ? `\n\nStanding pages (rebuilt shortly before this brief; the user checks them every morning):\n${ctx.pages.join('\n')}`
    : '';
  const skipped = ctx.skipped.length
    ? `\n\nSkipped by the user in a recent brief (they said it doesn't need them; don't raise it again, not even under watching, unless something material changed, and then put what changed in the title):\n${ctx.skipped.join('\n')}`
    : '';
  const fuText = followUpLines(ctx.followUps);
  const followUps = fuText
    ? `\n\nTracked follow-ups waiting on someone else's reply (check whether they replied; surface overdue ones as decisions with a drafted nudge if helpful, and keep open ones under watching):\n${fuText}`
    : '';
  const pageStep = ctx.pages.length
    ? ` For each standing page, give the one thing that changed (or that its refresh failed) as a watching line, or as a decision if it needs one, with that page's id as page_id so tapping the line opens the page; don't repeat the whole page.`
    : '';
  return `[morning brief] Prepare today's morning brief.

1. Gather: the context sources listed in your standing instructions; email, calendar and messages if you have tools for them; the Hermes Duet state below.
2. Pick the decisions that actually need the user today: at most 5, ranked by priority. Be specific (names, amounts, deadlines). Where a next step is obvious, prepare it and put it in the entry's draft (the full reply, the plan), but don't send anything.
3. Everything else worth knowing that needs no decision yet goes in watching, one line each. It's shown muted and never notifies, so don't pad the decisions with it.${pageStep}
  Every number or summary in an entry needs its provenance in that entry's sources: real item, task, file or page ids from the state below, or an absolute http(s) URL. Never invent an id.
4. Call post_brief once. Title it like "Good morning. N things need you today.", counting decisions only. Give entries one-tap actions where useful (action_message is what tapping sends you). An entry with a draft gets a button that hands the draft back to you as is; when that arrives, use it as drafted, through request_approval if it goes out. If nothing needs a decision today, still call it, with no entries and your watching list ("Good morning. Nothing needs you today."); it posts without notifying. Only if there is nothing to decide and nothing worth watching, skip post_brief.
5. Then reply with one short line, nothing more. Without a post_brief card that line is all the user sees, in the thread and without a notification, so make it say there was nothing today.

Waiting on the user in Hermes Duet:
${pendingLines(ctx.pending)}

Hermes Duet tasks (active, or finished in the last day):
${taskLines(ctx.tasks)}${pages}${followUps}${skipped}`;
}

/** `raised` is what today's briefs already showed the user (raisedToday). */
export function checkinPrompt(
  _s: Settings,
  ctx: { since: string; pending: Item[]; tasks: Task[]; raised: { decisions: string[]; watching: string[] }; followUps?: TrackedFollowUp[] },
) {
  const raised = ctx.raised.decisions.length
    ? `\n\nAlready raised today in a brief (don't raise these again; only if something material changed, such as a deadline moving up, raise it with what changed in the title):\n${ctx.raised.decisions.join('\n')}`
    : '';
  const watched = ctx.raised.watching.length
    ? `\n\nOn today's watching list (raise one only if it now needs a decision soon):\n${ctx.raised.watching.join('\n')}`
    : '';
  const overdueFollowUps = (ctx.followUps ?? []).filter((f) => f.due_at <= Date.now());
  const fuText = followUpLines(overdueFollowUps);
  const followUps = fuText
    ? `\n\nOverdue tracked follow-ups (raise if a nudge is needed now and not already raised today):\n${fuText}`
    : '';
  return `[check-in] Quiet check for anything new since ${ctx.since} that needs the user soon: an urgent email or message, a deadline today, a failed task, a meeting starting within the hour. Use the same sources as the morning brief, but look only at what's new.

Your text reply is never shown to the user. The only way to reach them is post_brief.
If nothing needs them, reply with exactly NOOP and nothing else. Don't call any Hermes Duet tools.
If something does, call post_brief with just those decisions (at least one; title like "Heads up: 2 things"; put any draft you prepared in the entry's draft), then reply with one short line. Every number or summary needs its provenance in sources (a real id from below or an absolute http(s) URL; never invent one). Something that only needs watching is not a reason to check in.

Already waiting on the user (don't repeat these):
${pendingLines(ctx.pending)}${raised}${watched}${followUps}

Hermes Duet tasks:
${taskLines(ctx.tasks)}`;
}

/** `auto`: the restart came from Duet itself after Hermes restarted mid-run, not from the user's "Try again". */
export function taskPrompt(task: Task, instructions: string, previousFailure?: string, auto = false) {
  const retry = !previousFailure
    ? ''
    : auto
      ? `\nThis is starting over on its own: Hermes restarted partway through the first attempt. Start from scratch and don't assume anything from that attempt was saved.\n`
      : `\nThe user tapped "Try again": an earlier attempt failed with "${previousFailure}". Start over, and avoid that failure if you can.\n`;
  return `[task ${task.id}] ${task.title}

${instructions}
${retry}
Work through this end to end in the background, in this one run. Do all research and subagent work inline — never call delegate_task: top-level delegations always run in the background, their results only arrive after your turn has ended, and that ends the task early with the work half done.
Keep the user's Tasks tab current with update_task (task_id="${task.id}"): set a progress line as you go, and mark steps done. Deliver files with deliver_file. If you hit something that needs approval or a decision, use request_approval / ask with task_id="${task.id}" and end your turn; you'll be resumed with the answer.
Your text replies are not shown to the user. When you finish, they get one handover card built from update_task: the result, the files you delivered, and your follow-ups.
So when finished, call update_task with status "done" (or "failed"), a one or two line result, and, where there are obvious next steps, up to three follow_ups (e.g. label "Draft the email", message "Draft an email to the board sharing the Q3 deck"). Every number or summary in the result needs its provenance in sources: real item, task, file or page ids, or an absolute http(s) URL. Never invent an id. Then end your turn with one short line.`;
}

/** The instructions a standing page's daily refresh task starts with (kept on the task, so "Try again" reuses them). */
export function pageRefreshInstructions(page: Page, currentPath: string | null) {
  const current = currentPath
    ? `The current version is at ${currentPath}. Read it (don't edit it) and keep its layout unless the instructions say otherwise.`
    : 'The current version is missing, so build it fresh.';
  return `Refresh the standing page "${page.title}" (Hermes Duet page ${page.id}). The user checks it every morning, and this refresh runs on a schedule shortly before their morning brief.

How to build it (written when the page was set up):
${page.instructions}

${current}
Rebuild it with today's data, write the new version to ${join(WORK_DIR, `page-${page.id}`)}${sep}, and hand it over with deliver_file as the same kind of file. That replaces the page's current version; don't call save_page. If a source can't be reached, still deliver the page and say on it what is stale.
When you mark the task done with update_task, also pass changed: one line on the single most important difference from the previous version, e.g. "Rent moved to Friday" or "No change since yesterday". It is pinned on the page in the Make tab and the morning brief calls it out.`;
}

/** `age` is set when the card was posted long enough ago that it may no longer hold (askAge). */
export function decisionPrompt(card: Item, decision: { approved?: boolean; answer?: string }, age?: string | null) {
  const c = card.card!;
  if (c.type === 'approval') return approvalPrompt(card, !!decision.approved, age);
  // A resume card was written by Duet, not the agent, so the agent needs its body: why the work stopped and how far it got.
  const said = c.resume && c.body ? ` The card said: "${c.body}"` : '';
  return `[answer ${card.id}] To "${c.title}" the user chose: "${decision.answer}". Continue accordingly.${said}${oldAskNote(age, 'answer')}`;
}
