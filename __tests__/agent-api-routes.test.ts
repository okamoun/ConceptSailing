const mockGet = jest.fn();
const mockUpdate = jest.fn();
const mockCollectionGet = jest.fn();

jest.mock('@/lib/firebaseAdmin', () => ({
  adminDb: () => ({
    collection: () => ({
      get: mockCollectionGet,
      doc: () => ({ get: mockGet, update: mockUpdate }),
    }),
  }),
}));

jest.mock('firebase-admin/firestore', () => ({
  FieldValue: { arrayUnion: (...items: unknown[]) => ({ __arrayUnion: items }) },
}));

jest.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) => ({
      status: init?.status ?? 200,
      json: async () => body,
    }),
  },
}));

import { GET } from '../app/api/agent/availability/route';
import { PATCH } from '../app/api/agent/availability/[id]/route';
import { POST } from '../app/api/agent/availability/[id]/notes/route';

const READ = 'r'.repeat(40);
const WRITE = 'w'.repeat(40);
const ID = 'AbCdEfGhIjKlMnOp';

function req(method: string, url: string, token?: string, body?: unknown) {
  void method;
  return {
    headers: { get: (name: string) => (name.toLowerCase() === 'authorization' && token ? `Bearer ${token}` : null) },
    nextUrl: new URL(`http://localhost${url}`),
    json: async () => {
      if (body === undefined) throw new Error('no body');
      return body;
    },
  } as never;
}
const ctx = { params: Promise.resolve({ id: ID }) };

beforeEach(() => {
  jest.clearAllMocks();
  process.env.AGENT_API_READ_TOKEN = READ;
  process.env.AGENT_API_WRITE_TOKEN = WRITE;
});

describe('GET /api/agent/availability', () => {
  it('requires a token', async () => {
    expect((await GET(req('GET', '/api/agent/availability'))).status).toBe(401);
    expect(mockCollectionGet).not.toHaveBeenCalled();
  });

  it('returns filtered bookings without contact details', async () => {
    mockCollectionGet.mockResolvedValue({
      docs: [
        { id: 'b', data: () => ({ status: 'signed', startDate: '2027-06-03', endDate: '2027-06-10', name: 'B', email: 'b@x.com' }) },
        { id: 'a', data: () => ({ status: 'web_request', startDate: '2027-05-01', endDate: '2027-05-08', name: 'A' }) },
        { id: 'c', data: () => ({ status: 'signed', startDate: '2026-01-01', endDate: '2026-01-08', name: 'C' }) },
      ],
    });
    const res = await GET(req('GET', '/api/agent/availability?from=2027-01-01&status=signed,web_request', READ));
    const data = await res.json();
    expect(res.status).toBe(200);
    expect(data.charters.map((c: { id: string }) => c.id)).toEqual(['a', 'b']);
    expect(JSON.stringify(data)).not.toContain('b@x.com');
  });

  it('rejects a bad filter', async () => {
    expect((await GET(req('GET', '/api/agent/availability?status=nope', READ))).status).toBe(400);
    expect((await GET(req('GET', '/api/agent/availability?from=tomorrow', READ))).status).toBe(400);
  });
});

describe('PATCH /api/agent/availability/[id]', () => {
  it('refuses the read-only token', async () => {
    const res = await PATCH(req('PATCH', `/x/${ID}`, READ, { status: 'signed' }), ctx);
    expect(res.status).toBe(403);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('rejects an invalid status', async () => {
    const res = await PATCH(req('PATCH', `/x/${ID}`, WRITE, { status: 'banana' }), ctx);
    expect(res.status).toBe(400);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('404s for an unknown booking', async () => {
    mockGet.mockResolvedValue({ exists: false });
    expect((await PATCH(req('PATCH', `/x/${ID}`, WRITE, { status: 'signed' }), ctx)).status).toBe(404);
  });

  it('changes only the status and logs it on the timeline', async () => {
    mockGet.mockResolvedValue({ exists: true, data: () => ({ status: 'proposal_sent' }) });
    const res = await PATCH(req('PATCH', `/x/${ID}`, WRITE, { status: 'signed', reason: 'contract in' }), ctx);
    const data = await res.json();
    expect(res.status).toBe(200);
    expect(data).toMatchObject({ changed: true, previousStatus: 'proposal_sent', status: 'signed' });
    const update = mockUpdate.mock.calls[0][0];
    expect(Object.keys(update).sort()).toEqual(['activityNotes', 'status']);
    expect(update.status).toBe('signed');
    expect(update.activityNotes.__arrayUnion[0].text).toContain('Proposal Sent to Signed');
  });

  it('does nothing when the status is already set', async () => {
    mockGet.mockResolvedValue({ exists: true, data: () => ({ status: 'signed' }) });
    const res = await PATCH(req('PATCH', `/x/${ID}`, WRITE, { status: 'signed' }), ctx);
    expect((await res.json()).changed).toBe(false);
    expect(mockUpdate).not.toHaveBeenCalled();
  });
});

describe('POST /api/agent/availability/[id]/notes', () => {
  it('refuses the read-only token', async () => {
    expect((await POST(req('POST', `/x/${ID}/notes`, READ, { text: 'hi' }), ctx)).status).toBe(403);
  });

  it('rejects an empty comment', async () => {
    expect((await POST(req('POST', `/x/${ID}/notes`, WRITE, { text: '  ' }), ctx)).status).toBe(400);
  });

  it('appends a comment signed by the agent', async () => {
    mockGet.mockResolvedValue({ exists: true, data: () => ({}) });
    const res = await POST(req('POST', `/x/${ID}/notes`, WRITE, { text: 'Checked against contract' }), ctx);
    expect(res.status).toBe(201);
    const update = mockUpdate.mock.calls[0][0];
    expect(Object.keys(update)).toEqual(['activityNotes']);
    expect(update.activityNotes.__arrayUnion[0]).toMatchObject({
      author: 'Claude (agent API)',
      text: 'Checked against contract',
    });
  });
});
