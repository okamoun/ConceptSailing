import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';
import { toBusyPeriods } from '@/lib/publicData';
import type { Charter } from '@/lib/availability';

export const dynamic = 'force-dynamic';

// Public calendar: the periods when the boat is taken, with no client details.
export async function GET() {
  try {
    const snap = await adminDb()
      .collection('availability')
      .select('status', 'startDate', 'endDate')
      .get();
    const periods = toBusyPeriods(snap.docs.map(d => d.data() as Pick<Charter, 'status' | 'startDate' | 'endDate'>));
    return NextResponse.json(
      { periods },
      { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' } },
    );
  } catch (err) {
    console.error('GET /api/availability failed:', err);
    return NextResponse.json({ error: 'Could not load availability.' }, { status: 500 });
  }
}
