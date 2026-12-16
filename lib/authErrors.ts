// Turns Firebase Auth errors from the admin sign-in form into messages that
// say what went wrong and, for setup problems, where to fix it.

export type SignInMethod = 'google' | 'emailLink';

function errorCode(err: unknown): string {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : '';
}

function currentHost(): string {
  return typeof window !== 'undefined' ? window.location.hostname : 'this website';
}

export function describeAuthError(err: unknown, method: SignInMethod): string {
  const code = errorCode(err);
  const methodName = method === 'google' ? 'Google' : 'Email link';

  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
    case 'auth/user-cancelled':
      return 'The Google sign-in window was closed before sign-in finished. Try again.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in window. Allow pop-ups for this site and try again.';
    case 'auth/unauthorized-domain':
    case 'auth/unauthorized-continue-uri':
      return `${currentHost()} is not an authorized domain for sign-in. In the Firebase console, add it under Authentication → Settings → Authorized domains.`;
    case 'auth/operation-not-allowed':
    case 'auth/configuration-not-found':
      return `${methodName} sign-in is not turned on for this Firebase project. Turn it on under Authentication → Sign-in method in the Firebase console.`;
    case 'auth/invalid-api-key':
    case 'auth/api-key-not-valid':
    case 'auth/api-key-not-valid.-please-pass-a-valid-api-key.':
      return "This site's Firebase settings are missing or wrong (the NEXT_PUBLIC_FIREBASE_* variables for this deployment).";
    case 'auth/web-storage-unsupported':
      return 'Your browser is blocking the storage sign-in needs (often private browsing or blocked cookies). Allow cookies for this site or try another browser.';
    case 'auth/network-request-failed':
      return 'Could not reach the sign-in service. Check your internet connection and try again.';
    case 'auth/too-many-requests':
      return 'Too many sign-in attempts. Wait a few minutes and try again.';
    case 'auth/quota-exceeded':
      return 'The daily limit for sign-in emails has been reached. Try again tomorrow, or use Google sign-in.';
    case 'auth/invalid-email':
    case 'auth/missing-email':
      return 'That email address is not valid.';
    case 'auth/account-exists-with-different-credential':
      return 'This email already signs in another way. Use the email link option instead.';
    case 'auth/user-disabled':
      return 'This account has been disabled in Firebase.';
  }

  const fallback = method === 'google'
    ? 'Google sign-in failed.'
    : 'Could not send the sign-in link. Check the address and try again.';
  return code ? `${fallback} (${code})` : fallback;
}
