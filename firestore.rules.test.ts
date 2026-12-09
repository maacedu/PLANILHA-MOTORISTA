/**
 * Adversarial "Dirty Dozen" Security Rules Verification Suite
 * Covers Identity, Integrity, and State invariants for /drivers/{driverId}
 */
export const dirtyDozenSecurityCases = [
  { name: '01. Unauthenticated list', op: 'list', auth: null, expected: 'PERMISSION_DENIED' },
  { name: '02. Cross-tenant list without ownerId filter', op: 'list', auth: 'userB', expected: 'PERMISSION_DENIED' },
  { name: '03. Cross-tenant get on userA driver', op: 'get', auth: 'userB', targetOwner: 'userA', expected: 'PERMISSION_DENIED' },
  { name: '04. Identity spoofing ownerId on create', op: 'create', auth: 'userA', payload: { ownerId: 'userB' }, expected: 'PERMISSION_DENIED' },
  { name: '05. Unverified email mutation', op: 'create', auth: { uid: 'userA', email_verified: false }, expected: 'PERMISSION_DENIED' },
  { name: '06. Shadow field injection (isAdmin)', op: 'create', auth: 'userA', payload: { isAdmin: true }, expected: 'PERMISSION_DENIED' },
  { name: '07. Invalid document ID poisoning', op: 'create', auth: 'userA', docId: 'bad$id', expected: 'PERMISSION_DENIED' },
  { name: '08. Oversized notes (>1000 chars)', op: 'update', auth: 'userA', payload: { notes: 'x'.repeat(1001) }, expected: 'PERMISSION_DENIED' },
  { name: '09. Empty driver name', op: 'create', auth: 'userA', payload: { name: '' }, expected: 'PERMISSION_DENIED' },
  { name: '10. Invalid status enum', op: 'update', auth: 'userA', payload: { status: 'hacked' }, expected: 'PERMISSION_DENIED' },
  { name: '11. Client timestamp forgery', op: 'create', auth: 'userA', payload: { createdAt: '2020-01-01T00:00:00Z' }, expected: 'PERMISSION_DENIED' },
  { name: '12. Immutable ownerId/createdAt mutation', op: 'update', auth: 'userA', payload: { ownerId: 'userB' }, expected: 'PERMISSION_DENIED' },
];
