import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from './firebase';

export const ALL_ADMIN_PAGES = [
  '/admin',
  '/admin/booking-summary',
  '/admin/availability',
  '/admin/reviews',
  '/admin/photos',
  '/admin/users',
  '/admin/proposals',
  '/admin/discussions',
  '/admin/financial',
  '/admin/themes',
  '/admin/reconcile',
] as const;

export type AdminPage = typeof ALL_ADMIN_PAGES[number];

// A staff member allowed into the admin area. Sign-in itself is handled by
// Firebase Authentication (Google or email link); this record only says what
// the signed-in email may do. Stored at staff/{lower-case email}, which is
// also what firestore.rules reads to authorise every admin read and write.
export interface AdminUser {
  email: string;
  name?: string;
  pages: AdminPage[];
  isSuperAdmin?: boolean;
  active?: boolean;       // false = access suspended without deleting the record
  updatedAt?: unknown;
}

const COL = 'staff';

export function staffId(email: string): string {
  return email.trim().toLowerCase();
}

export function displayName(user: Pick<AdminUser, 'email' | 'name'> | null | undefined): string {
  return user?.name?.trim() || user?.email || '';
}

// The admin page a path belongs to, for access checks: the longest entry of
// ALL_ADMIN_PAGES the path starts with. Detail routes such as
// /admin/bookings/123 fall under the dashboard ('/admin').
export function adminPageFor(pathname: string): AdminPage | null {
  if (pathname !== '/admin' && !pathname.startsWith('/admin/')) return null;
  let best: AdminPage = '/admin';
  for (const page of ALL_ADMIN_PAGES) {
    if ((pathname === page || pathname.startsWith(page + '/')) && page.length > best.length) best = page;
  }
  return best;
}

export async function getStaffMember(email: string): Promise<AdminUser | null> {
  const snap = await getDoc(doc(db, COL, staffId(email)));
  return snap.exists() ? (snap.data() as AdminUser) : null;
}

export async function getAllAdminUsers(): Promise<AdminUser[]> {
  const snap = await getDocs(collection(db, COL));
  return snap.docs.map(d => d.data() as AdminUser);
}

export async function saveAdminUser(user: Omit<AdminUser, 'updatedAt'>): Promise<void> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(user as Record<string, unknown>)) {
    if (v !== undefined) clean[k] = v;
  }
  clean.email = staffId(user.email);
  await setDoc(doc(db, COL, staffId(user.email)), { ...clean, updatedAt: serverTimestamp() }, { merge: true });
}

export async function deleteAdminUser(email: string): Promise<void> {
  await deleteDoc(doc(db, COL, staffId(email)));
}
