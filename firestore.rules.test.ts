/**
 * Security Rules Verification Spec for XAYLAP-KHOAN PRO
 * Validates the "Dirty Dozen" adversarial payloads defined in security_spec.md.
 * Run against Firebase Rules Emulator when @firebase/rules-unit-testing is installed.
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
    name: 'Unauthenticated Read of Worker PII',
    operation: 'get',
    path: '/users/uid_alice/companies/comp_1/workers/w_1',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified Email Write to Root Workspace',
    operation: 'create',
    path: '/users/uid_alice',
    auth: { uid: 'uid_alice', emailVerified: false },
    payload: {
      ownerId: 'uid_alice',
      displayName: 'Alice',
      activeCompanyId: 'comp_1',
      version: 1,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-Tenant Worker PII Read',
    operation: 'get',
    path: '/users/uid_alice/companies/comp_1/workers/w_1',
    auth: { uid: 'uid_bob', emailVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Cross-Tenant Worker Collection List Scraping',
    operation: 'list',
    path: '/users/uid_alice/companies/comp_1/workers',
    auth: { uid: 'uid_bob', emailVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Identity Spoofing on Company Create',
    operation: 'create',
    path: '/users/uid_alice/companies/comp_spoof',
    auth: { uid: 'uid_alice', emailVerified: true },
    payload: {
      id: 'comp_spoof',
      ownerId: 'uid_bob',
      mst: '0109999999',
      name: 'Spoof Corp',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Shadow / Ghost Field Injection on Update',
    operation: 'update',
    path: '/users/uid_alice/companies/comp_1',
    auth: { uid: 'uid_alice', emailVerified: true },
    payload: {
      name: 'Legit Update',
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Immutable ownerId / createdAt Tampering',
    operation: 'update',
    path: '/users/uid_alice/companies/comp_1',
    auth: { uid: 'uid_alice', emailVerified: true },
    payload: {
      ownerId: 'uid_bob',
      createdAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Client-Forged Timestamp on Create',
    operation: 'create',
    path: '/users/uid_alice/companies/comp_forged_time',
    auth: { uid: 'uid_alice', emailVerified: true },
    payload: {
      id: 'comp_forged_time',
      ownerId: 'uid_alice',
      createdAt: '2020-01-01T00:00:00Z',
      updatedAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Orphan Worker Create under Nonexistent Company',
    operation: 'create',
    path: '/users/uid_alice/companies/nonexistent_comp/workers/w_orphan',
    auth: { uid: 'uid_alice', emailVerified: true },
    payload: {
      id: 'w_orphan',
      ownerId: 'uid_alice',
      companyId: 'nonexistent_comp',
      code: 'NV99',
      fullName: 'Orphan Worker',
      role: 'THO_CHINH',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'ID Poisoning with Illegal Characters',
    operation: 'create',
    path: '/users/uid_alice/companies/comp$evil..id',
    auth: { uid: 'uid_alice', emailVerified: true },
    payload: {
      id: 'comp$evil..id',
      ownerId: 'uid_alice',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Value Poisoning with Oversized String & Invalid Role Enum',
    operation: 'update',
    path: '/users/uid_alice/companies/comp_1/workers/w_1',
    auth: { uid: 'uid_alice', emailVerified: true },
    payload: {
      fullName: 'A'.repeat(5000),
      role: 'SUPER_ADMIN',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Unbounded Batches Array Injection (> 24 items)',
    operation: 'update',
    path: '/users/uid_alice/companies/comp_1/projects/proj_1',
    auth: { uid: 'uid_alice', emailVerified: true },
    payload: {
      batches: Array.from({ length: 25 }, (_, i) => ({ id: `b_${i}` })),
    },
    expected: 'PERMISSION_DENIED',
  },
];
