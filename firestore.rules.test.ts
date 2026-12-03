/**
 * Phase 0 TDD Specification: Dirty Dozen Security Rule Test Cases
 * Verifies that all 12 adversarial payloads fail against firestore.rules invariants.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; emailVerified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Cross-user PII list attempt',
    operation: 'list',
    path: '/users/victim_uid/customers',
    auth: { uid: 'attacker_uid', emailVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified email write attempt',
    operation: 'create',
    path: '/users/user_1/customers/cust_1',
    auth: { uid: 'user_1', emailVerified: false },
    payload: { id: 'cust_1', ownerId: 'user_1', name: 'Test User' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Owner UID spoofing on create',
    operation: 'create',
    path: '/users/attacker_uid/customers/cust_1',
    auth: { uid: 'attacker_uid', emailVerified: true },
    payload: { id: 'cust_1', ownerId: 'victim_uid', name: 'Spoofed' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow / ghost field injection',
    operation: 'create',
    path: '/users/user_1/customers/cust_1',
    auth: { uid: 'user_1', emailVerified: true },
    payload: { id: 'cust_1', ownerId: 'user_1', name: 'Shadow', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Document ID poisoning with invalid characters',
    operation: 'create',
    path: '/users/user_1/customers/bad$id!payload',
    auth: { uid: 'user_1', emailVerified: true },
    payload: { id: 'bad$id!payload', ownerId: 'user_1', name: 'Bad ID' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Client timestamp forgery instead of request.time',
    operation: 'create',
    path: '/users/user_1/customers/cust_1',
    auth: { uid: 'user_1', emailVerified: true },
    payload: {
      id: 'cust_1',
      ownerId: 'user_1',
      name: 'Backdated',
      createdAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Immutable field tampering on update',
    operation: 'update',
    path: '/users/user_1/customers/cust_1',
    auth: { uid: 'user_1', emailVerified: true },
    payload: { ownerId: 'other_user', id: 'cust_2' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Oversized notes string (> 2000 chars)',
    operation: 'update',
    path: '/users/user_1/customers/cust_1',
    auth: { uid: 'user_1', emailVerified: true },
    payload: { notes: 'a'.repeat(5000) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Invalid color enum value',
    operation: 'update',
    path: '/users/user_1/customers/cust_1',
    auth: { uid: 'user_1', emailVerified: true },
    payload: { color: 'neon_pink' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Type-poisoned calledDates array',
    operation: 'update',
    path: '/users/user_1/customers/cust_1',
    auth: { uid: 'user_1', emailVerified: true },
    payload: { calledDates: [12345] },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Arbitrary settings document ID',
    operation: 'create',
    path: '/users/user_1/settings/admin_overrides',
    auth: { uid: 'user_1', emailVerified: true },
    payload: { ownerId: 'user_1', language: 'en', dailyCallGoal: 20 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Daily call goal out of bounds (> 500)',
    operation: 'update',
    path: '/users/user_1/settings/preferences',
    auth: { uid: 'user_1', emailVerified: true },
    payload: { dailyCallGoal: 9999 },
    expected: 'PERMISSION_DENIED',
  },
];
