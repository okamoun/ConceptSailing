import { getMarinaById, toMarinaId, DEFAULT_MARINA_ID } from '../app/marinas-data';

describe('marina lookup', () => {
  test('finds a marina by id', () => {
    expect(getMarinaById('corfu-gouvia')?.name).toBe('Corfu – Gouvia Marina');
  });

  test('finds a marina by its display name (legacy web bookings)', () => {
    expect(getMarinaById('Corfu – Gouvia Marina')?.id).toBe('corfu-gouvia');
  });

  test('returns undefined for empty or unknown values', () => {
    expect(getMarinaById('')).toBeUndefined();
    expect(getMarinaById('Atlantis')).toBeUndefined();
  });

  test('toMarinaId normalises names to ids and leaves others alone', () => {
    expect(toMarinaId('Corfu – Gouvia Marina')).toBe('corfu-gouvia');
    expect(toMarinaId('Nea Peramos Marina')).toBe(DEFAULT_MARINA_ID);
    expect(toMarinaId('alimos')).toBe('alimos');
    expect(toMarinaId(undefined)).toBeUndefined();
    expect(toMarinaId('Atlantis')).toBe('Atlantis');
  });
});
