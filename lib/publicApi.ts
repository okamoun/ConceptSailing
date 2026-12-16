// Browser-side calls to the public API routes in app/api/**. Public pages use
// these instead of reading Firestore directly, so the security rules can keep
// bookings and reviews private to staff.
import type {
  BookingRequest,
  BusyPeriod,
  ClientSpaceCharter,
  ManagedReview,
  ProposalAction,
  ProposalView,
  PublicReview,
  ReviewEdit,
} from './publicData';
import type { ProposalComment, ProposalStatus } from './availability';

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: init?.body ? { 'Content-Type': 'application/json', ...init.headers } : init?.headers,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data;
}

function isNotFound(err: unknown): boolean {
  return (err as { status?: number })?.status === 404;
}

const enc = encodeURIComponent;

// ── Availability ────────────────────────────────────────────────────────────

export async function fetchBusyPeriods(): Promise<BusyPeriod[]> {
  return (await call<{ periods: BusyPeriod[] }>('/api/availability')).periods;
}

export async function submitBookingRequest(request: BookingRequest): Promise<string> {
  return (await call<{ id: string }>('/api/booking-request', {
    method: 'POST',
    body: JSON.stringify(request),
  })).id;
}

// ── Proposal ────────────────────────────────────────────────────────────────

export async function fetchProposal(token: string): Promise<ProposalView | null> {
  try {
    return (await call<{ proposal: ProposalView | null }>(`/api/proposal/${enc(token)}`)).proposal;
  } catch (err) {
    if (isNotFound(err)) return null;
    throw err;
  }
}

export async function sendProposalAction(
  token: string,
  action: ProposalAction,
): Promise<{ status: ProposalStatus; comment: ProposalComment | null }> {
  return call(`/api/proposal/${enc(token)}`, { method: 'POST', body: JSON.stringify(action) });
}

// ── Client space ────────────────────────────────────────────────────────────

export async function fetchClientSpaceCharter(token: string): Promise<ClientSpaceCharter | null> {
  try {
    return (await call<{ charter: ClientSpaceCharter }>(`/api/client-space/${enc(token)}/charter`)).charter;
  } catch (err) {
    if (isNotFound(err)) return null;
    throw err;
  }
}

// ── Reviews ─────────────────────────────────────────────────────────────────

export async function fetchConfirmedReviews(): Promise<PublicReview[]> {
  return (await call<{ reviews: PublicReview[] }>('/api/reviews')).reviews;
}

export async function fetchManagedReview(token: string): Promise<ManagedReview | null> {
  try {
    return (await call<{ review: ManagedReview }>(`/api/reviews/manage/${enc(token)}`)).review;
  } catch (err) {
    if (isNotFound(err)) return null;
    throw err;
  }
}

export async function confirmManagedReview(token: string): Promise<void> {
  await call(`/api/reviews/manage/${enc(token)}`, { method: 'POST', body: JSON.stringify({ action: 'confirm' }) });
}

export async function editManagedReview(token: string, edit: ReviewEdit): Promise<void> {
  await call(`/api/reviews/manage/${enc(token)}`, { method: 'PUT', body: JSON.stringify(edit) });
}

export async function deleteManagedReview(token: string): Promise<void> {
  await call(`/api/reviews/manage/${enc(token)}`, { method: 'DELETE' });
}
