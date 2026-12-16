'use client';

import { useEffect, useRef, useState } from 'react';
import { useAdminAuth } from './AdminAuthContext';
import type { AdminUser } from '../../lib/adminUsers';
import { describeAuthError } from '../../lib/authErrors';

const defaultInput =
  'w-full bg-white/10 border border-white/25 text-white placeholder-blue-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-400';

interface Props {
  inputClassName?: string;
  /** Called once the account started here turns out to have staff access. */
  onSignedIn?: (user: AdminUser) => void;
  autoFocus?: boolean;
}

// Sign-in for staff: Google, or a one-time link sent by email. There are no
// passwords to manage; access is granted by adding the email on the Users page.
export default function AdminSignInForm({ inputClassName = defaultInput, onSignedIn, autoFocus }: Props) {
  const { status, signedInEmail, currentUser, signInWithGoogle, sendSignInLink, logout } = useAdminAuth();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [linkSentTo, setLinkSentTo] = useState('');
  const started = useRef(false);

  useEffect(() => {
    if (started.current && status === 'authed' && currentUser) {
      started.current = false;
      onSignedIn?.(currentUser);
    }
  }, [status, currentUser, onSignedIn]);

  async function handleGoogle() {
    setBusy(true);
    setError('');
    started.current = true;
    try {
      await signInWithGoogle();
    } catch (err) {
      started.current = false;
      console.error('Google sign-in failed:', err);
      setError(describeAuthError(err, 'google'));
    } finally {
      setBusy(false);
    }
  }

  async function handleEmailLink(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) { setError('Enter your email address.'); return; }
    setBusy(true);
    setError('');
    try {
      await sendSignInLink(email);
      setLinkSentTo(email.trim());
    } catch (err) {
      console.error('Sending the sign-in link failed:', err);
      setError(describeAuthError(err, 'emailLink'));
    } finally {
      setBusy(false);
    }
  }

  if (status === 'no_access') {
    return (
      <div className="space-y-3">
        <p role="alert" className="text-red-200 text-sm">
          {signedInEmail} doesn&apos;t have admin access. Ask the site owner to add this email on the Users page.
        </p>
        <button type="button" onClick={() => logout()} className="btn-primary w-full py-2 text-sm">
          Sign out
        </button>
      </div>
    );
  }

  if (linkSentTo) {
    return (
      <div className="space-y-3">
        <p className="text-blue-100 text-sm">
          We sent a sign-in link to <strong className="text-white">{linkSentTo}</strong>. Open it on this device to finish signing in.
        </p>
        <button type="button" onClick={() => setLinkSentTo('')} className="text-blue-300 hover:text-white text-xs">
          Use a different email
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={handleGoogle}
        disabled={busy || status === 'loading'}
        className="btn-primary w-full py-2.5 text-sm disabled:opacity-50"
      >
        Continue with Google
      </button>
      <div className="flex items-center gap-2 text-blue-300 text-xs">
        <span className="h-px flex-1 bg-white/20" />or<span className="h-px flex-1 bg-white/20" />
      </div>
      <form onSubmit={handleEmailLink} className="space-y-2">
        <input
          type="email"
          placeholder="Email address"
          aria-label="Email address"
          value={email}
          onChange={e => setEmail(e.target.value)}
          autoComplete="email"
          autoFocus={autoFocus}
          className={inputClassName}
        />
        <button
          type="submit"
          disabled={busy || status === 'loading'}
          className="w-full py-2 text-sm rounded-lg border border-white/30 text-white hover:bg-white/10 disabled:opacity-50 transition-colors"
        >
          Email me a sign-in link
        </button>
      </form>
      {error && <p role="alert" className="text-red-300 text-xs mb-0">{error}</p>}
    </div>
  );
}
