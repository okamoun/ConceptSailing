import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebaseAdmin';
import { parseBookingRequest } from '@/lib/publicData';

export const dynamic = 'force-dynamic';

// Booking request from /booking. Always stored as a 'web_request' charter.
export async function POST(req: NextRequest) {
  const parsed = parseBookingRequest(await req.json().catch(() => null));
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  try {
    const ref = await adminDb().collection('availability').add({
      ...parsed,
      status: 'web_request',
      createdAt: FieldValue.serverTimestamp(),
    });
    return NextResponse.json({ id: ref.id }, { status: 201 });
  } catch (err) {
    console.error('POST /api/booking-request failed:', err);
    return NextResponse.json({ error: 'Could not save your request.' }, { status: 500 });
  }
}
