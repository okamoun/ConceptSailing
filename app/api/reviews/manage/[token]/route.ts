import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { findOneByField } from '@/lib/firebaseAdmin';
import { isValidToken, parseReviewEdit, toManagedReview } from '@/lib/publicData';
import type { Review } from '@/lib/reviews';

export const dynamic = 'force-dynamic';

// The links emailed to a reviewer (/reviews/manage?token=…) let them confirm,
// edit or delete their own review. The token is the only credential.
type Params = { params: Promise<{ token: string }> };

const notFound = () =>
  NextResponse.json({ error: 'Review not found. This link may be expired or already used.' }, { status: 404 });

async function load(token: string) {
  return isValidToken(token) ? findOneByField('reviews', 'token', token) : null;
}

function failed(what: string, err: unknown) {
  console.error(`${what} /api/reviews/manage failed:`, err);
  return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
}

export async function GET(_req: NextRequest, { params }: Params) {
  try {
    const doc = await load((await params).token);
    if (!doc) return notFound();
    return NextResponse.json(
      { review: toManagedReview({ id: doc.id, ...doc.data() } as Review) },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    return failed('GET', err);
  }
}

// { action: 'confirm' } publishes a pending review.
export async function POST(req: NextRequest, { params }: Params) {
  const body = (await req.json().catch(() => null)) as { action?: unknown } | null;
  if (body?.action !== 'confirm') return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  try {
    const doc = await load((await params).token);
    if (!doc) return notFound();
    if (doc.get('status') !== 'confirmed') {
      await doc.ref.update({ status: 'confirmed', confirmedAt: FieldValue.serverTimestamp() });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return failed('POST', err);
  }
}

// Editing sends the review back to pending until it is confirmed again.
export async function PUT(req: NextRequest, { params }: Params) {
  const edit = parseReviewEdit(await req.json().catch(() => null));
  if (!edit) return NextResponse.json({ error: 'Please fill in every field.' }, { status: 400 });
  try {
    const doc = await load((await params).token);
    if (!doc) return notFound();
    await doc.ref.update({ ...edit, status: 'pending', confirmedAt: null });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return failed('PUT', err);
  }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    const doc = await load((await params).token);
    if (!doc) return notFound();
    await doc.ref.delete();
    return NextResponse.json({ ok: true });
  } catch (err) {
    return failed('DELETE', err);
  }
}
