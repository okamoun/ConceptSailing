import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebaseAdmin';
import { authorizeAgent, newAgentNote, parseNote } from '@/lib/agentApi';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

type Params = { params: Promise<{ id: string }> };

// Add a comment to a booking's activity timeline: { "text": "..." }.
// It only appends; existing notes are never edited or removed.
export async function POST(req: NextRequest, { params }: Params) {
  const auth = authorizeAgent(req.headers.get('authorization'), 'write');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status, headers: NO_STORE });

  const { id } = await params;
  if (!/^[A-Za-z0-9]{10,40}$/.test(id)) {
    return NextResponse.json({ error: 'Booking not found.' }, { status: 404, headers: NO_STORE });
  }
  const text = parseNote(await req.json().catch(() => null));
  if (!text) {
    return NextResponse.json({ error: 'Body must be { text } with a non-empty text.' }, { status: 400, headers: NO_STORE });
  }

  try {
    const ref = adminDb().collection('availability').doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'Booking not found.' }, { status: 404, headers: NO_STORE });
    }
    const note = newAgentNote(text);
    await ref.update({ activityNotes: FieldValue.arrayUnion(note) });
    return NextResponse.json({ ok: true, id, note }, { status: 201, headers: NO_STORE });
  } catch (err) {
    console.error('POST /api/agent/availability/[id]/notes failed:', err);
    return NextResponse.json({ error: 'Could not add the comment.' }, { status: 500, headers: NO_STORE });
  }
}
