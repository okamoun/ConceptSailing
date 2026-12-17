import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';
import { authorizeAgent, parseStatusFilter, toAgentView } from '@/lib/agentApi';
import type { Charter } from '@/lib/availability';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

// Token-protected list of bookings for an assistant (see lib/agentApi.ts).
// Query: ?from=YYYY-MM-DD (bookings ending on/after), ?to=YYYY-MM-DD (starting on/before),
//        ?status=web_request,signed (comma-separated).
export async function GET(req: NextRequest) {
  const auth = authorizeAgent(req.headers.get('authorization'), 'read');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status, headers: NO_STORE });

  const params = req.nextUrl.searchParams;
  const from = params.get('from');
  const to = params.get('to');
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  if ((from && !iso.test(from)) || (to && !iso.test(to))) {
    return NextResponse.json({ error: 'from/to must be YYYY-MM-DD.' }, { status: 400, headers: NO_STORE });
  }
  const statusParam = params.get('status');
  const statuses = parseStatusFilter(statusParam);
  if (statusParam && !statuses) {
    return NextResponse.json({ error: 'Unknown status in filter.' }, { status: 400, headers: NO_STORE });
  }

  try {
    const snap = await adminDb().collection('availability').get();
    const charters = snap.docs
      .map(d => ({ id: d.id, ...d.data() }) as Charter)
      .filter(c => !from || c.endDate >= from)
      .filter(c => !to || c.startDate <= to)
      .filter(c => !statuses || statuses.includes(c.status))
      .sort((a, b) => a.startDate.localeCompare(b.startDate))
      .map(toAgentView);
    return NextResponse.json({ count: charters.length, charters }, { headers: NO_STORE });
  } catch (err) {
    console.error('GET /api/agent/availability failed:', err);
    return NextResponse.json({ error: 'Could not load bookings.' }, { status: 500, headers: NO_STORE });
  }
}
