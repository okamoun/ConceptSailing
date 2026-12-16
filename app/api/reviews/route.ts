import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';
import { sortPublicReviews, toPublicReview } from '@/lib/publicData';
import type { Review } from '@/lib/reviews';

export const dynamic = 'force-dynamic';

// Confirmed reviews for the site, without reviewer emails or manage tokens.
export async function GET() {
  try {
    const snap = await adminDb().collection('reviews').where('status', '==', 'confirmed').get();
    const reviews = sortPublicReviews(snap.docs.map(d => toPublicReview({ id: d.id, ...d.data() } as Review)));
    return NextResponse.json(
      { reviews },
      { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' } },
    );
  } catch (err) {
    console.error('GET /api/reviews failed:', err);
    return NextResponse.json({ error: 'Could not load reviews.' }, { status: 500 });
  }
}
