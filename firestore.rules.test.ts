/**
 * Adversarial Security Rules Specification & Test Cases for /leaderboard/{entryId}.
 * Verifies all "Dirty Dozen" payloads against firestore.rules constraints.
 */

export interface LeaderboardPayload {
  ownerId: string;
  displayName: string;
  avatarUrl?: string;
  highScore: number | string;
  unlockedLevel: number;
  totalStars: number;
  isPublic: boolean | string;
  createdAt: unknown;
  updatedAt: unknown;
  [extraKey: string]: unknown;
}

export const dirtyDozenPayloads: Array<{ name: string; entryId: string; payload: Partial<LeaderboardPayload>; expected: 'PERMISSION_DENIED' }> = [
  {
    name: '1. Unauthenticated write',
    entryId: 'uid1',
    payload: { ownerId: 'uid1', displayName: 'Anon', highScore: 100, unlockedLevel: 1, totalStars: 3, isPublic: true },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '2. Unverified email spoof',
    entryId: 'uid1',
    payload: { ownerId: 'uid1', displayName: 'Unverified', highScore: 100, unlockedLevel: 1, totalStars: 3, isPublic: true },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '3. Identity spoofing via path mismatch',
    entryId: 'uidVictim',
    payload: { ownerId: 'uidAttacker', displayName: 'Spoofer', highScore: 999, unlockedLevel: 5, totalStars: 12, isPublic: true },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '4. Identity spoofing via ownerId mismatch',
    entryId: 'uidAttacker',
    payload: { ownerId: 'uidVictim', displayName: 'Spoofer', highScore: 999, unlockedLevel: 5, totalStars: 12, isPublic: true },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '5. Shadow / ghost field injection',
    entryId: 'uid1',
    payload: { ownerId: 'uid1', displayName: 'Hacker', highScore: 500, unlockedLevel: 2, totalStars: 6, isPublic: true, isAdmin: true },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '6. ID poisoning (oversized or invalid characters)',
    entryId: 'a'.repeat(160),
    payload: { ownerId: 'uid1', displayName: 'Overflow', highScore: 500, unlockedLevel: 2, totalStars: 6, isPublic: true },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '7. Display name exhaustion (> 40 chars)',
    entryId: 'uid1',
    payload: { ownerId: 'uid1', displayName: 'X'.repeat(120), highScore: 500, unlockedLevel: 2, totalStars: 6, isPublic: true },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '8. Client-forged timestamp != request.time',
    entryId: 'uid1',
    payload: { ownerId: 'uid1', displayName: 'TimeTraveler', highScore: 500, unlockedLevel: 2, totalStars: 6, isPublic: true, createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '9. Mutating immutable ownerId or createdAt on update',
    entryId: 'uid1',
    payload: { ownerId: 'uidOther', displayName: 'Mutator', highScore: 600, unlockedLevel: 3, totalStars: 9, isPublic: true },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '10. Negative or out-of-bounds highScore tampering',
    entryId: 'uid1',
    payload: { ownerId: 'uid1', displayName: 'Cheater', highScore: 9999999999, unlockedLevel: 2, totalStars: 6, isPublic: true },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '11. Value type poisoning (string highScore)',
    entryId: 'uid1',
    payload: { ownerId: 'uid1', displayName: 'Poison', highScore: '999999', unlockedLevel: 2, totalStars: 6, isPublic: true },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '12. Unscoped list query without isPublic == true filter',
    entryId: '*',
    payload: { isPublic: false },
    expected: 'PERMISSION_DENIED'
  }
];
