// Server-only Firebase Admin SDK. Import this ONLY from API routes or other
// server code: it holds a service-account credential that bypasses the
// Firestore security rules. Never import it from a 'use client' file.
//
// Credentials (server-side env vars, never NEXT_PUBLIC_):
//   FIREBASE_SERVICE_ACCOUNT_KEY  The service-account JSON key, either as the
//                                 raw JSON or base64-encoded.
// With NEXT_PUBLIC_FIREBASE_EMULATORS=true it talks to the local Firestore
// emulator instead and needs no key.
import { cert, getApps, initializeApp, type App, type ServiceAccount } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

const APP_NAME = 'conceptsailing-admin';

function emulatorsEnabled(): boolean {
  return process.env.NEXT_PUBLIC_FIREBASE_EMULATORS === 'true';
}

function readServiceAccount(): ServiceAccount {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_KEY?.trim();
  if (!raw) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_KEY is not set (see docs/ADMIN_AUTH.md).');
  }
  const json = raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
  const parsed = JSON.parse(json) as { project_id?: string; client_email?: string; private_key?: string };
  if (!parsed.client_email || !parsed.private_key) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_KEY is not a service-account JSON key.');
  }
  return {
    projectId: parsed.project_id,
    clientEmail: parsed.client_email,
    // Keys pasted into some dashboards keep "\n" escaped.
    privateKey: parsed.private_key.replace(/\\n/g, '\n'),
  };
}

function adminApp(): App {
  const existing = getApps().find(a => a.name === APP_NAME);
  if (existing) return existing;

  if (emulatorsEnabled()) {
    process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
    return initializeApp(
      { projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'demo-local' },
      APP_NAME,
    );
  }

  const account = readServiceAccount();
  return initializeApp(
    {
      credential: cert(account),
      projectId: account.projectId || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    },
    APP_NAME,
  );
}

let firestore: Firestore | null = null;

export function adminDb(): Firestore {
  if (!firestore) firestore = getFirestore(adminApp());
  return firestore;
}

/** The first document whose `field` equals `value`, or null. */
export async function findOneByField(
  collection: string,
  field: string,
  value: string,
): Promise<FirebaseFirestore.QueryDocumentSnapshot | null> {
  const snap = await adminDb().collection(collection).where(field, '==', value).limit(1).get();
  return snap.empty ? null : snap.docs[0];
}
