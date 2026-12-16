import { NextRequest, NextResponse } from 'next/server';
import { findOneByField } from '@/lib/firebaseAdmin';
import { isValidToken, toClientSpaceCharter } from '@/lib/publicData';
import type { Charter } from '@/lib/availability';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ token: string }> };

// The booking behind a client-space link, limited to what the client space shows.
export async function GET(_req: NextRequest, { params }: Params) {
  const { token } = await params;
  const notFound = NextResponse.json({ error: 'Not found.' }, { status: 404 });
  if (!isValidToken(token)) return notFound;
  try {
    const doc = await findOneByField('availability', 'clientSpaceToken', token);
    if (!doc) return notFound;
    const charter = toClientSpaceCharter({ id: doc.id, ...doc.data() } as Charter);
    return NextResponse.json({ charter }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('GET /api/client-space/charter failed:', err);
    return NextResponse.json({ error: 'Could not load the booking.' }, { status: 500 });
  }
}
