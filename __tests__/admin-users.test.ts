jest.mock('../lib/firebase', () => ({ db: {}, auth: {}, storage: {} }));
jest.mock('firebase/firestore', () => ({}));

import { adminPageFor, staffId, displayName } from '../lib/adminUsers';

describe('adminPageFor', () => {
  test('maps each admin section to its page', () => {
    expect(adminPageFor('/admin')).toBe('/admin');
    expect(adminPageFor('/admin/financial')).toBe('/admin/financial');
    expect(adminPageFor('/admin/proposals/abc')).toBe('/admin/proposals');
  });

  test('detail routes without their own page fall under the dashboard', () => {
    expect(adminPageFor('/admin/bookings/123')).toBe('/admin');
    expect(adminPageFor('/admin/bookings/123/edit')).toBe('/admin');
  });

  test('does not match look-alike prefixes or non-admin paths', () => {
    expect(adminPageFor('/admin/usersX')).toBe('/admin');
    expect(adminPageFor('/administrator')).toBeNull();
    expect(adminPageFor('/booking')).toBeNull();
  });
});

describe('staffId and displayName', () => {
  test('staff ids are trimmed, lower-case emails', () => {
    expect(staffId('  Agent@Example.COM ')).toBe('agent@example.com');
  });

  test('display name prefers the name, then the email', () => {
    expect(displayName({ email: 'a@b.c', name: 'Dana' })).toBe('Dana');
    expect(displayName({ email: 'a@b.c', name: '  ' })).toBe('a@b.c');
    expect(displayName(null)).toBe('');
  });
});
