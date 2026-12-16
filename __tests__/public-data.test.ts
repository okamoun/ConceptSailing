import {
  isValidToken,
  parseBookingRequest,
  parseProposalAction,
  parseReviewEdit,
  proposalActionUpdates,
  sortPublicReviews,
  toBusyPeriods,
  toClientSpaceCharter,
  toProposalView,
  toPublicReview,
  isDateBusy,
} from '../lib/publicData';
import type { Charter, ProposalData } from '../lib/availability';
import type { Review } from '../lib/reviews';

const PROPOSAL: ProposalData = {
  token: 'a'.repeat(32),
  status: 'sent',
  pricing: {
    basePrice: 10000, currency: 'EUR', apaPercentage: 25, vatPercentage: 13,
    securityDeposit: 2000, discountPercentage: 0, extras: [],
  },
  paymentTerms: [],
  comments: [],
  adminNotes: 'internal: client is price sensitive',
  expiresAt: '2026-06-01',
  sentAt: null,
  viewedAt: null,
};

const CHARTER: Charter = {
  id: 'charter-1',
  status: 'confirmed',
  startDate: '2026-07-01',
  endDate: '2026-07-08',
  name: 'Jean Dupont',
  email: 'jean@example.com',
  phone: '+33 6 12 34 56 78',
  passengers: 4,
  boat: 'BlueOne',
  deliveryPoint: 'mykonos',
  note: 'internal note',
  contractValue: 25000,
  brokerCommission: 10,
  clientSpaceToken: 'b'.repeat(48),
  activityNotes: [{ id: '1', author: 'admin', text: 'called', createdAt: '2026-01-01' }],
  createdAt: null,
  proposal: PROPOSAL,
};

describe('isValidToken', () => {
  it('accepts hex tokens and rejects anything else', () => {
    expect(isValidToken('a'.repeat(32))).toBe(true);
    expect(isValidToken('0123456789abcdef'.repeat(3))).toBe(true);
    expect(isValidToken('short')).toBe(false);
    expect(isValidToken('A'.repeat(32))).toBe(false);
    expect(isValidToken('../'.repeat(12))).toBe(false);
    expect(isValidToken(undefined)).toBe(false);
  });
});

describe('toBusyPeriods', () => {
  it('keeps only taken dates and drops every client detail', () => {
    const periods = toBusyPeriods([
      CHARTER,
      { ...CHARTER, status: 'web_request', startDate: '2026-08-01', endDate: '2026-08-08' },
      { ...CHARTER, status: 'canceled', startDate: '2026-09-01', endDate: '2026-09-08' },
      { ...CHARTER, status: 'owner_use', startDate: '2026-05-01', endDate: '2026-05-03' },
    ]);
    expect(periods).toEqual([
      { startDate: '2026-05-01', endDate: '2026-05-03' },
      { startDate: '2026-07-01', endDate: '2026-07-08' },
    ]);
    expect(JSON.stringify(periods)).not.toMatch(/Jean|example\.com|confirmed/);
  });

  it('isDateBusy checks inclusive ranges', () => {
    const periods = [{ startDate: '2026-07-01', endDate: '2026-07-08' }];
    expect(isDateBusy('2026-07-01', periods)).toBe(true);
    expect(isDateBusy('2026-07-08', periods)).toBe(true);
    expect(isDateBusy('2026-07-09', periods)).toBe(false);
  });
});

describe('toProposalView', () => {
  it('omits admin notes, financials, tokens and internal notes', () => {
    const view = toProposalView(CHARTER)!;
    const json = JSON.stringify(view);
    expect(view.name).toBe('Jean Dupont');
    expect(view.proposal.status).toBe('sent');
    expect(json).not.toContain('price sensitive');
    expect(json).not.toContain('internal note');
    expect(json).not.toContain('25000');
    expect(json).not.toContain('a'.repeat(32));
    expect(json).not.toContain('b'.repeat(48));
    expect(json).not.toContain('called');
  });

  it('returns null when the charter has no proposal', () => {
    expect(toProposalView({ ...CHARTER, proposal: undefined })).toBeNull();
  });
});

describe('proposal actions', () => {
  const now = 'NOW';

  it('parses only known actions with a bounded comment', () => {
    expect(parseProposalAction({ action: 'approve' })).toEqual({ action: 'approve' });
    expect(parseProposalAction({ action: 'delete' })).toBeNull();
    expect(parseProposalAction({ action: 'comment', author: ' ', text: 'hi' })).toBeNull();
    const long = parseProposalAction({ action: 'comment', author: 'A', text: 'x'.repeat(9000) });
    expect(long && long.action === 'comment' && long.text.length).toBe(5000);
    // A client can never post as an admin.
    expect(parseProposalAction({ action: 'comment', author: 'A', text: 'hi', isAdmin: true }))
      .toEqual({ action: 'comment', author: 'A', text: 'hi' });
  });

  it('records the first view only', () => {
    expect(proposalActionUpdates(PROPOSAL, { action: 'view' }, { now }))
      .toEqual({ 'proposal.status': 'viewed', 'proposal.viewedAt': now });
    expect(proposalActionUpdates({ ...PROPOSAL, status: 'commented' }, { action: 'view' }, { now })).toBeNull();
  });

  it('allows approve/reject once, never on drafts', () => {
    expect(proposalActionUpdates(PROPOSAL, { action: 'approve' }, { now })).toEqual({ 'proposal.status': 'approved' });
    expect(proposalActionUpdates({ ...PROPOSAL, status: 'commented' }, { action: 'reject' }, { now }))
      .toEqual({ 'proposal.status': 'rejected' });
    expect(proposalActionUpdates({ ...PROPOSAL, status: 'approved' }, { action: 'reject' }, { now }))
      .toHaveProperty('error');
    expect(proposalActionUpdates({ ...PROPOSAL, status: 'draft' }, { action: 'approve' }, { now }))
      .toHaveProperty('error');
  });

  it('comments set status to commented unless already answered', () => {
    const action = { action: 'comment' as const, author: 'A', text: 'hi' };
    expect(proposalActionUpdates(PROPOSAL, action, { now, appendComment: 'APPEND' }))
      .toEqual({ 'proposal.comments': 'APPEND', 'proposal.status': 'commented' });
    expect(proposalActionUpdates({ ...PROPOSAL, status: 'approved' }, action, { now, appendComment: 'APPEND' }))
      .toEqual({ 'proposal.comments': 'APPEND' });
  });
});

describe('toClientSpaceCharter', () => {
  it('returns only the fields the client space shows', () => {
    const c = toClientSpaceCharter(CHARTER);
    expect(Object.keys(c).sort()).toEqual([
      'boat', 'deliveryPoint', 'disembarkationPort', 'email', 'embarkationPoint', 'endDate',
      'holidayDescription', 'name', 'passengers', 'phone', 'redeliveryPoint', 'selectedTheme', 'startDate',
    ]);
    expect(JSON.stringify(c)).not.toMatch(/internal|25000|price sensitive/);
  });
});

describe('reviews', () => {
  const review: Review = {
    id: 'r1', token: 'c'.repeat(48), status: 'confirmed', name: 'Alice', email: 'alice@example.com',
    title: 'Great', description: 'Loved it', rating: 5, photos: [], createdAt: null,
    confirmedAt: { toDate: () => new Date('2026-03-01T00:00:00Z') } as unknown as Review['confirmedAt'],
    order: 0,
  };

  it('public reviews carry no email or manage token', () => {
    const pub = toPublicReview(review);
    expect(pub.confirmedAt).toBe('2026-03-01T00:00:00.000Z');
    expect(JSON.stringify(pub)).not.toMatch(/alice@example|cccc/);
  });

  it('sorts by order, then most recently confirmed', () => {
    const a = { ...toPublicReview(review), id: 'a', confirmedAt: '2026-01-01' };
    const b = { ...toPublicReview(review), id: 'b', confirmedAt: '2026-02-01' };
    const c = { ...toPublicReview(review), id: 'c', order: 5, confirmedAt: '2025-01-01' };
    expect(sortPublicReviews([a, b, c]).map(r => r.id)).toEqual(['c', 'b', 'a']);
  });

  it('validates review edits', () => {
    expect(parseReviewEdit({ title: 'T', description: 'D', name: 'N', rating: 4 }))
      .toEqual({ title: 'T', description: 'D', name: 'N', rating: 4 });
    expect(parseReviewEdit({ title: 'T', description: 'D', name: 'N', rating: 9 })).toBeNull();
    expect(parseReviewEdit({ title: '', description: 'D', name: 'N', rating: 4 })).toBeNull();
  });
});

describe('parseBookingRequest', () => {
  const valid = {
    startDate: '2026-07-01', endDate: '2026-07-08', name: 'Jean', email: 'jean@example.com',
    passengers: 4, boat: 'BlueOne', deliveryPoint: 'mykonos',
  };

  it('accepts a normal request and drops unknown fields', () => {
    const r = parseBookingRequest({ ...valid, status: 'confirmed', contractValue: 1 });
    expect(r).toEqual(valid);
  });

  it('defaults the end date to the start date', () => {
    expect(parseBookingRequest({ ...valid, endDate: '' })).toMatchObject({ endDate: '2026-07-01' });
  });

  it.each([
    [{ ...valid, name: '' }],
    [{ ...valid, email: 'not-an-email' }],
    [{ ...valid, startDate: '01/07/2026' }],
    [{ ...valid, endDate: '2026-06-01' }],
    [{ ...valid, endDate: '2027-07-01' }],
    [{ ...valid, passengers: 0 }],
    [{ ...valid, passengers: '4' }],
    [null],
  ])('rejects %j', body => {
    expect(parseBookingRequest(body)).toHaveProperty('error');
  });
});
