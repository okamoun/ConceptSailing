import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebaseAdmin';
import { authorizeAgent, parseStatusUpdate, statusChangeNote } from '@/lib/agentApi';
import type { Charter } from '@/lib/availability';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

type Params = { params: Promise<{ id: string }> };

// Change a booking's status: { "status": "signed", "reason": "optional" }.
// This is the only field it can change. Every change adds an entry to the
// booking's activity notes, so it shows in the admin timeline.
export async function PATCH(req: NextRequest, { params }: Params) {
  const auth = authorizeAgent(req.headers.get('authorization'), 'write');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status, headers: NO_STORE });

  const { id } = await params;
  if (!/^[A-Za-z0-9]{10,40}$/.test(id)) {
    return NextResponse.json({ error: 'Booking not found.' }, { status: 404, headers: NO_STORE });
  }
  const update = parseStatusUpdate(await req.json().catch(() => null));
  if (!update) {
    return NextResponse.json({ error: 'Body must be { status, reason? } with a valid status.' }, { status: 400, headers: NO_STORE });
  }

  try {
    const ref = adminDb().collection('availability').doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'Booking not found.' }, { status: 404, headers: NO_STORE });
    }
    const previous = (snap.data() as Pick<Charter, 'status'>).status;
    if (previous === update.status) {
      return NextResponse.json({ ok: true, id, status: previous, changed: false }, { headers: NO_STORE });
    }
    const note = statusChangeNote(previous, update.status, update.reason);
    await ref.update({ status: update.status, activityNotes: FieldValue.arrayUnion(note) });
    return NextResponse.json(
      { ok: true, id, previousStatus: previous, status: update.status, changed: true, note },
      { headers: NO_STORE },
    );
  } catch (err) {
    console.error('PATCH /api/agent/availability/[id] failed:', err);
    return NextResponse.json({ error: 'Could not update the booking.' }, { status: 500, headers: NO_STORE });
  }
}
