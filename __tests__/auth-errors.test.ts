import { describeAuthError } from '../lib/authErrors';

const err = (code: string) => Object.assign(new Error(code), { code });

describe('describeAuthError', () => {
  it('names the unauthorized domain and where to add it', () => {
    const msg = describeAuthError(err('auth/unauthorized-domain'), 'google');
    expect(msg).toContain('localhost');
    expect(msg).toContain('Authorized domains');
  });

  it('explains a blocked or closed popup', () => {
    expect(describeAuthError(err('auth/popup-blocked'), 'google')).toMatch(/blocked/);
    expect(describeAuthError(err('auth/popup-closed-by-user'), 'google')).toMatch(/closed/);
  });

  it('says which sign-in method is not turned on', () => {
    expect(describeAuthError(err('auth/operation-not-allowed'), 'google')).toMatch(/^Google sign-in is not turned on/);
    expect(describeAuthError(err('auth/operation-not-allowed'), 'emailLink')).toMatch(/^Email link sign-in is not turned on/);
  });

  it('points at the Firebase settings for a bad API key', () => {
    expect(describeAuthError(err('auth/invalid-api-key'), 'google')).toContain('NEXT_PUBLIC_FIREBASE_');
  });

  it('shows the code for unknown errors and a plain message without one', () => {
    expect(describeAuthError(err('auth/something-new'), 'google')).toBe('Google sign-in failed. (auth/something-new)');
    expect(describeAuthError(new Error('boom'), 'emailLink'))
      .toBe('Could not send the sign-in link. Check the address and try again.');
  });
});
