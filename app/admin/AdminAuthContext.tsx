'use client';

import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  GoogleAuthProvider,
  sendSignInLinkToEmail,
  isSignInWithEmailLink,
  signInWithEmailLink,
  signOut,
} from 'firebase/auth';
import { auth } from '../../lib/firebase';
import { getStaffMember, ALL_ADMIN_PAGES, type AdminPage, type AdminUser } from '../../lib/adminUsers';

// Where the email address is kept between "send me a link" and clicking it,
// so the link can be completed without asking for the address again.
const LINK_EMAIL_KEY = 'admin_signin_email';
// The old browser-only session; removed on load so it can't linger.
const LEGACY_SESSION_KEY = 'admin_session';

export type AdminAuthStatus = 'loading' | 'signed_out' | 'no_access' | 'authed';

interface AuthCtx {
  status: AdminAuthStatus;
  authed: boolean;
  /** Email of the signed-in Firebase account, even when it has no staff access. */
  signedInEmail: string | null;
  currentUser: AdminUser | null;
  allowedPages: AdminPage[];
  isSuperAdmin: boolean;
  signInWithGoogle: () => Promise<void>;
  sendSignInLink: (email: string) => Promise<void>;
  logout: () => Promise<void>;
}

const noop = async () => {};

const AdminAuthContext = createContext<AuthCtx>({
  status: 'loading',
  authed: false,
  signedInEmail: null,
  currentUser: null,
  allowedPages: [],
  isSuperAdmin: false,
  signInWithGoogle: noop,
  sendSignInLink: noop,
  logout: noop,
});

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AdminAuthStatus>('loading');
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<AdminUser | null>(null);

  useEffect(() => {
    try { localStorage.removeItem(LEGACY_SESSION_KEY); } catch { /* storage unavailable */ }

    // Finish an email-link sign-in when the user arrives from the link.
    if (isSignInWithEmailLink(auth, window.location.href)) {
      let email = '';
      try { email = localStorage.getItem(LINK_EMAIL_KEY) ?? ''; } catch { /* ignore */ }
      if (!email) email = window.prompt('Confirm your email address to finish signing in') ?? '';
      if (email) {
        signInWithEmailLink(auth, email, window.location.href)
          .catch(() => { /* expired or already used: the sign-in form is shown again */ })
          .finally(() => {
            try { localStorage.removeItem(LINK_EMAIL_KEY); } catch { /* ignore */ }
            const url = new URL(window.location.href);
            url.search = '';
            window.history.replaceState(null, '', url.toString());
          });
      }
    }

    return onAuthStateChanged(auth, async user => {
      if (!user?.email) {
        setSignedInEmail(null);
        setCurrentUser(null);
        setStatus('signed_out');
        return;
      }
      setSignedInEmail(user.email);
      try {
        const staff = user.emailVerified ? await getStaffMember(user.email) : null;
        if (staff && staff.active !== false) {
          setCurrentUser(staff);
          setStatus('authed');
          return;
        }
      } catch { /* rules refused the read: treat as no access */ }
      setCurrentUser(null);
      setStatus('no_access');
    });
  }, []);

  async function signInWithGoogle() {
    await signInWithPopup(auth, new GoogleAuthProvider());
  }

  async function sendSignInLink(email: string) {
    const clean = email.trim();
    await sendSignInLinkToEmail(auth, clean, {
      url: `${window.location.origin}/admin`,
      handleCodeInApp: true,
    });
    try { localStorage.setItem(LINK_EMAIL_KEY, clean); } catch { /* ignore */ }
  }

  async function logout() {
    await signOut(auth);
  }

  const isSuperAdmin = currentUser?.isSuperAdmin ?? false;
  const allowedPages: AdminPage[] = isSuperAdmin
    ? [...ALL_ADMIN_PAGES]
    : (currentUser?.pages ?? []);

  return (
    <AdminAuthContext.Provider
      value={{
        status,
        authed: status === 'authed',
        signedInEmail,
        currentUser,
        allowedPages,
        isSuperAdmin,
        signInWithGoogle,
        sendSignInLink,
        logout,
      }}
    >
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth() {
  return useContext(AdminAuthContext);
}
