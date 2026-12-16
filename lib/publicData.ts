// What the public pages may see of private Firestore data, and validation of
// what they may write. Used by the API routes in app/api/** (which read with
// the Admin SDK) and by the pages that call them. Pure functions only: this
// file must not import the Firebase SDKs, so it is safe on client and server.
import type {
  Charter,
  CharterStatus,
  ProposalComment,
  ProposalData,
  ProposalStatus,
} from './availability';
import type { Review } from './reviews';

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

/** Secret link tokens are lower-case hex (proposal: 32, client space / review: 48). */
export function isValidToken(token: unknown): token is string {
  return typeof token === 'string' && /^[a-f0-9]{16,128}$/.test(token);
}

/** Converts a Firestore Timestamp (client or Admin SDK) to an ISO string. */
export function timestampToIso(value: unknown): string | null {
  if (value && typeof value === 'object' && 'toDate' in value
      && typeof (value as { toDate: unknown }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return null;
}

function cleanString(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const s = value.trim();
  if (!s) return undefined;
  return s.slice(0, max);
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && ISO_DATE.test(value) && !Number.isNaN(Date.parse(value));
}

// ---------------------------------------------------------------------------
// Public availability calendar
// ---------------------------------------------------------------------------

/** A period when the boat is not available. No client details, no status. */
export interface BusyPeriod {
  startDate: string;
  endDate: string;
}

// Public view: web requests and canceled charters leave the dates open
// (mirrors isPubliclyAvailable in lib/availability.ts).
const PUBLICLY_OPEN: CharterStatus[] = ['web_request', 'canceled'];

export function toBusyPeriods(
  charters: Array<Pick<Charter, 'status' | 'startDate' | 'endDate'>>,
): BusyPeriod[] {
  return charters
    .filter(c => !PUBLICLY_OPEN.includes(c.status) && isIsoDate(c.startDate) && isIsoDate(c.endDate))
    .map(c => ({ startDate: c.startDate, endDate: c.endDate }))
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
}

export function isDateBusy(dateStr: string, periods: BusyPeriod[]): boolean {
  return periods.some(p => dateStr >= p.startDate && dateStr <= p.endDate);
}

// ---------------------------------------------------------------------------
// Proposal page (/proposal/[token])
// ---------------------------------------------------------------------------

export interface ProposalView {
  id: string; // charter id, shown as the proposal reference
  startDate: string;
  endDate: string;
  name?: string;
  email?: string;
  phone?: string;
  passengers?: number;
  boat?: string;
  embarkationPoint?: string;
  deliveryPoint?: string;
  redeliveryPoint?: string;
  selectedTheme?: string;
  holidayDescription?: string;
  proposal: Pick<ProposalData,
    'status' | 'pricing' | 'paymentTerms' | 'inclusions' | 'specialConditions' | 'comments' | 'expiresAt'>;
}

/** Strips admin-only data (admin notes, financials, documents, tokens). */
export function toProposalView(charter: Charter): ProposalView | null {
  const p = charter.proposal;
  if (!p) return null;
  return {
    id: charter.id,
    startDate: charter.startDate,
    endDate: charter.endDate,
    name: charter.name,
    email: charter.email,
    phone: charter.phone,
    passengers: charter.passengers,
    boat: charter.boat,
    embarkationPoint: charter.embarkationPoint,
    deliveryPoint: charter.deliveryPoint,
    redeliveryPoint: charter.redeliveryPoint,
    selectedTheme: charter.selectedTheme,
    holidayDescription: charter.holidayDescription,
    proposal: {
      status: p.status,
      pricing: p.pricing,
      paymentTerms: p.paymentTerms ?? [],
      inclusions: p.inclusions,
      specialConditions: p.specialConditions,
      comments: p.comments ?? [],
      expiresAt: p.expiresAt,
    },
  };
}

export type ProposalAction =
  | { action: 'view' }
  | { action: 'approve' }
  | { action: 'reject' }
  | { action: 'comment'; author: string; text: string };

export const MAX_PROPOSAL_COMMENTS = 200;

/** A comment written by the client (never an admin comment). */
export function newClientComment(author: string, text: string, now = new Date()): ProposalComment {
  return { id: now.getTime().toString(), author, text, createdAt: now.toISOString(), isAdmin: false };
}

export function parseProposalAction(body: unknown): ProposalAction | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  switch (b.action) {
    case 'view':
    case 'approve':
    case 'reject':
      return { action: b.action };
    case 'comment': {
      const author = cleanString(b.author, 100);
      const text = cleanString(b.text, 5000);
      return author && text ? { action: 'comment', author, text } : null;
    }
    default:
      return null;
  }
}

/**
 * The Firestore field updates a client action makes on a proposal, or an
 * error when the action is not allowed in the proposal's state (null: nothing
 * to write). `now` is a server-timestamp sentinel and `appendComment` the
 * arrayUnion sentinel holding the new comment, both made by the caller.
 */
export function proposalActionUpdates(
  current: Pick<ProposalData, 'status' | 'comments'>,
  action: ProposalAction,
  sentinels: { now: unknown; appendComment?: unknown },
): Record<string, unknown> | { error: string } | null {
  const status: ProposalStatus = current.status;
  if (status === 'draft') return { error: 'This proposal has not been sent yet.' };
  const decided = status === 'approved' || status === 'rejected';

  switch (action.action) {
    case 'view':
      // Only the first view of a sent proposal is recorded.
      return status === 'sent' ? { 'proposal.status': 'viewed', 'proposal.viewedAt': sentinels.now } : null;
    case 'approve':
      if (decided) return { error: 'This proposal has already been answered.' };
      return { 'proposal.status': 'approved' };
    case 'reject':
      if (decided) return { error: 'This proposal has already been answered.' };
      return { 'proposal.status': 'rejected' };
    case 'comment': {
      if ((current.comments?.length ?? 0) >= MAX_PROPOSAL_COMMENTS) {
        return { error: 'Too many comments on this proposal. Please contact us directly.' };
      }
      if (sentinels.appendComment === undefined) return { error: 'Missing comment.' };
      const updates: Record<string, unknown> = { 'proposal.comments': sentinels.appendComment };
      if (!decided) updates['proposal.status'] = 'commented';
      return updates;
    }
  }
}

// ---------------------------------------------------------------------------
// Client space (/client-space/[token]/*)
// ---------------------------------------------------------------------------

/** The charter fields the client space and its exports display. */
export type ClientSpaceCharter = Pick<Charter,
  | 'startDate' | 'endDate' | 'name' | 'email' | 'phone' | 'passengers' | 'boat'
  | 'embarkationPoint' | 'disembarkationPort' | 'deliveryPoint' | 'redeliveryPoint'
  | 'selectedTheme' | 'holidayDescription'>;

export function toClientSpaceCharter(charter: Charter): ClientSpaceCharter {
  return {
    startDate: charter.startDate,
    endDate: charter.endDate,
    name: charter.name,
    email: charter.email,
    phone: charter.phone,
    passengers: charter.passengers,
    boat: charter.boat,
    embarkationPoint: charter.embarkationPoint,
    disembarkationPort: charter.disembarkationPort,
    deliveryPoint: charter.deliveryPoint,
    redeliveryPoint: charter.redeliveryPoint,
    selectedTheme: charter.selectedTheme,
    holidayDescription: charter.holidayDescription,
  };
}

// ---------------------------------------------------------------------------
// Reviews
// ---------------------------------------------------------------------------

/** A confirmed review as shown on the site: no email, no manage token. */
export interface PublicReview {
  id: string;
  name: string;
  title: string;
  description: string;
  rating: number;
  photos: string[];
  confirmedAt: string | null;
  order: number;
}

export function toPublicReview(review: Review): PublicReview {
  return {
    id: review.id,
    name: review.name,
    title: review.title,
    description: review.description,
    rating: review.rating,
    photos: Array.isArray(review.photos) ? review.photos : [],
    confirmedAt: timestampToIso(review.confirmedAt),
    order: review.order ?? 0,
  };
}

export function sortPublicReviews(reviews: PublicReview[]): PublicReview[] {
  return [...reviews].sort((a, b) => {
    if (b.order !== a.order) return b.order - a.order;
    return (b.confirmedAt ?? '').localeCompare(a.confirmedAt ?? '');
  });
}

/** What the reviewer sees on /reviews/manage (their own review, no token). */
export type ManagedReview = Omit<PublicReview, 'confirmedAt' | 'order'> & {
  status: Review['status'];
};

export function toManagedReview(review: Review): ManagedReview {
  return {
    id: review.id,
    status: review.status,
    name: review.name,
    title: review.title,
    description: review.description,
    rating: review.rating,
    photos: Array.isArray(review.photos) ? review.photos : [],
  };
}

export type ReviewEdit = Pick<Review, 'title' | 'description' | 'rating' | 'name'>;

export function parseReviewEdit(body: unknown): ReviewEdit | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  const title = cleanString(b.title, 200);
  const description = cleanString(b.description, 5000);
  const name = cleanString(b.name, 100);
  const rating = typeof b.rating === 'number' ? Math.round(b.rating) : NaN;
  if (!title || !description || !name || !(rating >= 1 && rating <= 5)) return null;
  return { title, description, name, rating };
}

// ---------------------------------------------------------------------------
// Booking request from /booking
// ---------------------------------------------------------------------------

export interface BookingRequest {
  startDate: string;
  endDate: string;
  name: string;
  email: string;
  phone?: string;
  boat?: string;
  passengers?: number;
  embarkationPoint?: string;
  deliveryPoint?: string;
  redeliveryPoint?: string;
  holidayDescription?: string;
  selectedTheme?: string;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_BOOKING_DAYS = 120;

/** Validates a booking request; returns the clean record or an error string. */
export function parseBookingRequest(body: unknown): BookingRequest | { error: string } {
  if (!body || typeof body !== 'object') return { error: 'Invalid request.' };
  const b = body as Record<string, unknown>;

  const name = cleanString(b.name, 200);
  const email = cleanString(b.email, 254);
  if (!name) return { error: 'Name is required.' };
  if (!email || !EMAIL.test(email)) return { error: 'A valid email is required.' };

  if (!isIsoDate(b.startDate)) return { error: 'A valid start date is required.' };
  const startDate = b.startDate;
  const endDate = b.endDate === undefined || b.endDate === '' ? startDate : b.endDate;
  if (!isIsoDate(endDate) || endDate < startDate) return { error: 'Invalid end date.' };
  const days = (Date.parse(endDate) - Date.parse(startDate)) / 86_400_000;
  if (days > MAX_BOOKING_DAYS) return { error: 'The requested period is too long.' };

  let passengers: number | undefined;
  if (b.passengers !== undefined) {
    if (typeof b.passengers !== 'number' || !Number.isInteger(b.passengers)
        || b.passengers < 1 || b.passengers > 50) {
      return { error: 'Invalid number of passengers.' };
    }
    passengers = b.passengers;
  }

  const req: BookingRequest = { startDate, endDate, name, email };
  const optional: Array<[keyof BookingRequest, number]> = [
    ['phone', 50], ['boat', 100], ['embarkationPoint', 200], ['deliveryPoint', 200],
    ['redeliveryPoint', 200], ['holidayDescription', 5000], ['selectedTheme', 200],
  ];
  for (const [key, max] of optional) {
    const v = cleanString(b[key], max);
    if (v !== undefined) (req as unknown as Record<string, unknown>)[key] = v;
  }
  if (passengers !== undefined) req.passengers = passengers;
  return req;
}
