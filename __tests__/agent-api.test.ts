import {
  authorizeAgent,
  newAgentNote,
  parseNote,
  parseStatusFilter,
  parseStatusUpdate,
  statusChangeNote,
  toAgentView,
  MAX_NOTE_LENGTH,
} from '../lib/agentApi';
import type { Charter } from '../lib/availability';

const READ = 'r'.repeat(40);
const WRITE = 'w'.repeat(40);
const ENV = { AGENT_API_READ_TOKEN: READ, AGENT_API_WRITE_TOKEN: WRITE };

describe('authorizeAgent', () => {
  it('is disabled (503) when no usable token is configured', () => {
    expect(authorizeAgent(`Bearer ${READ}`, 'read', {})).toMatchObject({ ok: false, status: 503 });
    // Too short to be a real secret, so it counts as not configured.
    expect(authorizeAgent('Bearer short', 'read', { AGENT_API_READ_TOKEN: 'short' }))
      .toMatchObject({ ok: false, status: 503 });
  });

  it('rejects a missing or malformed header', () => {
    expect(authorizeAgent(null, 'read', ENV)).toMatchObject({ ok: false, status: 401 });
    expect(authorizeAgent(READ, 'read', ENV)).toMatchObject({ ok: false, status: 401 });
    expect(authorizeAgent('Basic abc', 'read', ENV)).toMatchObject({ ok: false, status: 401 });
  });

  it('rejects a wrong token', () => {
    expect(authorizeAgent(`Bearer ${'x'.repeat(40)}`, 'read', ENV)).toMatchObject({ ok: false, status: 401 });
  });

  it('lets the read token read but not write', () => {
    expect(authorizeAgent(`Bearer ${READ}`, 'read', ENV)).toEqual({ ok: true, scope: 'read' });
    expect(authorizeAgent(`Bearer ${READ}`, 'write', ENV)).toMatchObject({ ok: false, status: 403 });
  });

  it('lets the write token do both', () => {
    expect(authorizeAgent(`Bearer ${WRITE}`, 'write', ENV)).toEqual({ ok: true, scope: 'write' });
    expect(authorizeAgent(`Bearer ${WRITE}`, 'read', ENV)).toEqual({ ok: true, scope: 'write' });
  });

  it('works with only a write token configured', () => {
    expect(authorizeAgent(`Bearer ${WRITE}`, 'write', { AGENT_API_WRITE_TOKEN: WRITE })).toMatchObject({ ok: true });
    expect(authorizeAgent(`Bearer ${READ}`, 'read', { AGENT_API_WRITE_TOKEN: WRITE })).toMatchObject({ ok: false, status: 401 });
  });
});

describe('parsers', () => {
  it('accepts only known statuses', () => {
    expect(parseStatusUpdate({ status: 'signed' })).toEqual({ status: 'signed' });
    expect(parseStatusUpdate({ status: 'signed', reason: '  contract received ' }))
      .toEqual({ status: 'signed', reason: 'contract received' });
    expect(parseStatusUpdate({ status: 'deleted' })).toBeNull();
    expect(parseStatusUpdate({})).toBeNull();
    expect(parseStatusUpdate(null)).toBeNull();
  });

  it('parses a status filter', () => {
    expect(parseStatusFilter('web_request, signed')).toEqual(['web_request', 'signed']);
    expect(parseStatusFilter('signed,bogus')).toBeNull();
    expect(parseStatusFilter(null)).toBeNull();
  });

  it('trims, bounds and rejects empty notes', () => {
    expect(parseNote({ text: '  hello ' })).toBe('hello');
    expect(parseNote({ text: '   ' })).toBeNull();
    expect(parseNote({ text: 42 })).toBeNull();
    expect(parseNote({ text: 'a'.repeat(MAX_NOTE_LENGTH + 50) })).toHaveLength(MAX_NOTE_LENGTH);
  });
});

describe('notes written by the agent', () => {
  const when = new Date('2026-12-17T14:00:00.000Z');

  it('identifies the agent as the author', () => {
    expect(newAgentNote('hi', when)).toEqual({
      id: String(when.getTime()),
      author: 'Claude (agent API)',
      text: 'hi',
      createdAt: '2026-12-17T14:00:00.000Z',
    });
  });

  it('records the old and new status and the reason', () => {
    const note = statusChangeNote('proposal_sent', 'signed', 'MYBA signed', when);
    expect(note.text).toBe('Status changed from Proposal Sent to Signed via the agent API. Reason: MYBA signed');
  });
});

describe('toAgentView', () => {
  it('drops contact details and secret tokens', () => {
    const charter = {
      id: 'abc123',
      status: 'signed',
      startDate: '2027-06-03',
      endDate: '2027-06-10',
      name: 'Kathy McPeek',
      email: 'kathy@example.com',
      phone: '+1 555 0100',
      clientSpaceToken: 'secretclienttoken',
      documents: [{ id: '1', name: 'passport.pdf', url: 'https://x', path: 'p', uploadedAt: '', uploadedBy: '' }],
      proposal: { token: 'secretproposaltoken', status: 'approved' },
      activityNotes: [{ id: '1', author: 'Olivier', text: 'Called client', createdAt: '2026-10-01T00:00:00.000Z' }],
      createdAt: null,
    } as unknown as Charter;

    const view = toAgentView(charter);
    const json = JSON.stringify(view);
    expect(view).toMatchObject({ id: 'abc123', status: 'signed', name: 'Kathy McPeek', proposalStatus: 'approved' });
    expect(view.activityNotes).toHaveLength(1);
    for (const secret of ['kathy@example.com', '555 0100', 'secretclienttoken', 'secretproposaltoken', 'passport.pdf']) {
      expect(json).not.toContain(secret);
    }
  });
});
