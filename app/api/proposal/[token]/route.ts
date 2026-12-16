import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { findOneByField } from '@/lib/firebaseAdmin';
import {
  isValidToken,
  newClientComment,
  parseProposalAction,
  proposalActionUpdates,
  toProposalView,
} from '@/lib/publicData';
import type { Charter } from '@/lib/availability';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ token: string }> };

async function loadByToken(token: string) {
  const doc = await findOneByField('availability', 'proposal.token', token);
  if (!doc) return null;
  const charter = { id: doc.id, ...doc.data() } as Charter;
  return charter.proposal ? { doc, charter } : null;
}

const notFound = () => NextResponse.json({ error: 'Proposal not found.' }, { status: 404 });

// The proposal a client was sent, without admin notes or internal data.
export async function GET(_req: NextRequest, { params }: Params) {
  const { token } = await params;
  if (!isValidToken(token)) return notFound();
  try {
    const found = await loadByToken(token);
    if (!found) return notFound();
    return NextResponse.json(
      { proposal: toProposalView(found.charter) },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    console.error('GET /api/proposal failed:', err);
    return NextResponse.json({ error: 'Could not load the proposal.' }, { status: 500 });
  }
}

// Client actions: { action: 'view' | 'approve' | 'reject' } or
// { action: 'comment', author, text }.
export async function POST(req: NextRequest, { params }: Params) {
  const { token } = await params;
  if (!isValidToken(token)) return notFound();

  const action = parseProposalAction(await req.json().catch(() => null));
  if (!action) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });

  try {
    const found = await loadByToken(token);
    if (!found) return notFound();

    const comment = action.action === 'comment' ? newClientComment(action.author, action.text) : undefined;
    const updates = proposalActionUpdates(found.charter.proposal!, action, {
      now: FieldValue.serverTimestamp(),
      appendComment: comment ? FieldValue.arrayUnion(comment) : undefined,
    });
    if (updates && 'error' in updates) {
      return NextResponse.json({ error: updates.error }, { status: 409 });
    }
    if (updates) await found.doc.ref.update(updates);

    const status = (updates?.['proposal.status'] as string | undefined) ?? found.charter.proposal!.status;
    return NextResponse.json({ ok: true, status, comment: comment ?? null });
  } catch (err) {
    console.error('POST /api/proposal failed:', err);
    return NextResponse.json({ error: 'Could not save. Please try again.' }, { status: 500 });
  }
}
