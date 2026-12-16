import {
  collection,
  doc,
  addDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import { db } from './firebase';

export interface Review {
  id: string;
  token: string;
  status: 'pending' | 'confirmed';
  name: string;
  email: string;
  title: string;
  description: string;
  rating: number;
  photos: string[];
  createdAt: Timestamp | null;
  confirmedAt: Timestamp | null;
  order: number;
}

const COLLECTION = 'reviews';

export async function createReview(data: Omit<Review, 'id' | 'createdAt' | 'confirmedAt'>): Promise<string> {
  const ref = await addDoc(collection(db, COLLECTION), {
    ...data,
    createdAt: serverTimestamp(),
    confirmedAt: null,
  });
  return ref.id;
}

export async function getAllReviews(): Promise<Review[]> {
  const snap = await getDocs(collection(db, COLLECTION));
  return snap.docs
    .map(d => ({ id: d.id, ...d.data() } as Review))
    .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
}

export async function updateReviewOrder(id: string, order: number): Promise<void> {
  await updateDoc(doc(db, COLLECTION, id), { order });
}

export async function adminDeleteReview(id: string): Promise<void> {
  await deleteDoc(doc(db, COLLECTION, id));
}
