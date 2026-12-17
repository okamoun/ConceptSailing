// Helpers for the token-protected agent API (app/api/agent/**): an assistant such
// as Claude reads bookings and, with a second token, changes a booking's status or
// adds a comment. Pure functions only (no Firebase imports) so they are easy to test.
//
// Two server-side env vars, each at least 32 characters, e.g. from `openssl rand -hex 32`:
//   AGENT_API_READ_TOKEN   may list bookings
//   AGENT_API_WRITE_TOKEN  may also change a status and add comments
// If neither is set the whole API answers 503 and does nothing.
import { createHash, timingSafeEqual } from 'crypto';
// Types only: lib/availability.ts loads the browser Firebase SDK, which must not
// be pulled into server routes (same rule as lib/publicData.ts).
import type { Charter, CharterStatus } from './availability';

// Mirrors CHARTER_STATUS_LABEL in lib/availability.ts. The Record type makes the
// compiler flag it if a status is added there and not here.
const STATUS_LABEL: Record<CharterStatus, string> = {
  web_request:     'Web Request',
  broker_request:  'Broker Request',
  serious_request: 'Serious Request',
  proposal_sent:   'Proposal Sent',
  confirmed:       'Confirmed',
  signed:          'Signed',
  canceled:        'Canceled',
  owner_use:       'Owner Use',
  maintenance:     'Maintenance',
};

export type AgentScope = 'read' | 'write';

export const AGENT_AUTHOR = 'Claude (agent API)';
export const MIN_TOKEN_LENGTH = 32;
export const MAX_NOTE_LENGTH = 2000;
export const MAX_REASON_LENGTH = 300;

export type AuthResult =
  | { ok: true; scope: AgentScope }
  | { ok: false; status: 401 | 403 | 503; error: string };

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

function sameToken(given: string, expected: string): boolean {
  // Hash both so the comparison is constant-time whatever the lengths.
  return timingSafeEqual(digest(given), digest(expected));
}

function usable(token: string | undefined): token is string {
  return typeof token === 'string' && token.length >= MIN_TOKEN_LENGTH;
}

/** Checks `Authorization: Bearer <token>` and says what the caller may do. */
export function authorizeAgent(
  authorization: string | null,
  required: AgentScope,
  env: Record<string, string | undefined> = process.env,
): AuthResult {
  const readToken = env.AGENT_API_READ_TOKEN?.trim();
  const writeToken = env.AGENT_API_WRITE_TOKEN?.trim();
  if (!usable(readToken) && !usable(writeToken)) {
    return { ok: false, status: 503, error: 'The agent API is not enabled.' };
  }

  const match = /^Bearer\s+(\S+)$/i.exec(authorization ?? '');
  if (!match) return { ok: false, status: 401, error: 'Missing bearer token.' };
  const given = match[1];

  if (usable(writeToken) && sameToken(given, writeToken)) return { ok: true, scope: 'write' };
  if (usable(readToken) && sameToken(given, readToken)) {
    return required === 'read'
      ? { ok: true, scope: 'read' }
      : { ok: false, status: 403, error: 'This token is read-only.' };
  }
  return { ok: false, status: 401, error: 'Invalid token.' };
}

// ---------------------------------------------------------------------------
// What the agent may see
// ---------------------------------------------------------------------------

export interface AgentCharterView {
  id: string;
  status: CharterStatus;
  name: string | null;
  startDate: string;
  endDate: string;
  passengers: number | null;
  embarkationPoint: string | null;
  disembarkationPort: string | null;
  deliveryPoint: string | null;
  redeliveryPoint: string | null;
  note: string | null;
  externalRef: string | null;
  contractValue: number | null;
  proposalStatus: string | null;
  createdAt: string | null;
  activityNotes: Array<{ id: string; author: string; text: string; createdAt: string }>;
}

function iso(value: unknown): string | null {
  if (value && typeof value === 'object' && 'toDate' in value
      && typeof (value as { toDate: unknown }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return typeof value === 'string' ? value : null;
}

/**
 * Booking data without contact details or secrets: no email, phone, passport or
 * document links, and none of the secret link tokens.
 */
export function toAgentView(charter: Charter): AgentCharterView {
  return {
    id: charter.id,
    status: charter.status,
    name: charter.name ?? null,
    startDate: charter.startDate,
    endDate: charter.endDate,
    passengers: charter.passengers ?? null,
    embarkationPoint: charter.embarkationPoint ?? null,
    disembarkationPort: charter.disembarkationPort ?? null,
    deliveryPoint: charter.deliveryPoint ?? null,
    redeliveryPoint: charter.redeliveryPoint ?? null,
    note: charter.note ?? null,
    externalRef: charter.externalRef ?? null,
    contractValue: charter.contractValue ?? null,
    proposalStatus: charter.proposal?.status ?? null,
    createdAt: iso(charter.createdAt),
    activityNotes: (charter.activityNotes ?? []).map(n => ({
      id: n.id,
      author: n.author,
      text: n.text,
      createdAt: n.createdAt,
    })),
  };
}

// ---------------------------------------------------------------------------
// What the agent may write (and nothing else)
// ---------------------------------------------------------------------------

const STATUSES = Object.keys(STATUS_LABEL) as CharterStatus[];

export function isCharterStatus(value: unknown): value is CharterStatus {
  return typeof value === 'string' && (STATUSES as string[]).includes(value);
}

export function parseStatusFilter(raw: string | null): CharterStatus[] | null {
  if (!raw) return null;
  const wanted = raw.split(',').map(s => s.trim()).filter(Boolean);
  return wanted.length > 0 && wanted.every(isCharterStatus) ? wanted : null;
}

export interface StatusUpdate {
  status: CharterStatus;
  reason?: string;
}

export function parseStatusUpdate(body: unknown): StatusUpdate | null {
  if (!body || typeof body !== 'object') return null;
  const { status, reason } = body as Record<string, unknown>;
  if (!isCharterStatus(status)) return null;
  const cleanReason = typeof reason === 'string' ? reason.trim().slice(0, MAX_REASON_LENGTH) : '';
  return cleanReason ? { status, reason: cleanReason } : { status };
}

export function parseNote(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null;
  const { text } = body as Record<string, unknown>;
  if (typeof text !== 'string') return null;
  const clean = text.trim();
  return clean ? clean.slice(0, MAX_NOTE_LENGTH) : null;
}

export interface AgentNote {
  id: string;
  author: string;
  text: string;
  createdAt: string;
}

export function newAgentNote(text: string, now: Date = new Date()): AgentNote {
  return {
    id: now.getTime().toString(),
    author: AGENT_AUTHOR,
    text,
    createdAt: now.toISOString(),
  };
}

/** The audit entry written to a booking's timeline whenever its status changes. */
export function statusChangeNote(
  from: CharterStatus | undefined,
  to: CharterStatus,
  reason?: string,
  now: Date = new Date(),
): AgentNote {
  const fromLabel = from ? STATUS_LABEL[from] ?? from : 'unknown';
  const text = `Status changed from ${fromLabel} to ${STATUS_LABEL[to]} via the agent API.`
    + (reason ? ` Reason: ${reason}` : '');
  return newAgentNote(text, now);
}
