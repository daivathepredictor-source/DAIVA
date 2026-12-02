/**
 * Payload-First Security Test Specification for firestore.rules
 * Verifies the "Dirty Dozen" adversarial scenarios against /users, /seekers, /connections,
 * /swayamvars, /participants, /messages, and /swayamvarMarriages.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  authUid: string | null;
  emailVerified?: boolean;
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Seeker or Swayamvar List',
    operation: 'list',
    path: '/swayamvars',
    authUid: null,
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Multiple Profiles Under Same Google Account',
    operation: 'create',
    path: '/seekers/second_profile_id',
    authUid: 'attacker_uid',
    emailVerified: true,
    payload: {
      ownerUid: 'attacker_uid',
      name: 'Duplicate Profile',
      date: '1998-05-15',
      time: '08:30',
      city: 'Mumbai',
      latitude: 18.97,
      longitude: 72.83,
      gender: 'Male',
      maritalStatus: 'Single',
      visibility: 'public',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Forged National ID Verified Badge Without /users Proof',
    operation: 'update',
    path: '/seekers/attacker_uid',
    authUid: 'attacker_uid',
    emailVerified: true,
    payload: {
      isIdVerified: true,
      verifiedIdType: 'Passport',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Unverified User Hosting Swayamvar',
    operation: 'create',
    path: '/swayamvars/sw_unverified',
    authUid: 'unverified_id_uid',
    emailVerified: true,
    payload: {
      hostUid: 'unverified_id_uid',
      hostSeekerId: 'unverified_id_uid',
      hostName: 'Unverified Host',
      hostCity: 'Delhi',
      hostGender: 'Male',
      hostAge: 26,
      title: 'Test Swayamvar',
      status: 'active',
      visibility: 'public',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Unverified User Requesting to Join Swayamvar',
    operation: 'create',
    path: '/swayamvars/sw_1/participants/unverified_id_uid',
    authUid: 'unverified_id_uid',
    emailVerified: true,
    payload: {
      uid: 'unverified_id_uid',
      seekerId: 'unverified_id_uid',
      swayamvarId: 'sw_1',
      hostUid: 'host_uid',
      name: 'Unverified Joiner',
      city: 'Pune',
      gender: 'Female',
      age: 24,
      maritalStatus: 'Single',
      compatibilityScore: 82,
      status: 'pending',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Self-Approved Swayamvar Join Bypass',
    operation: 'create',
    path: '/swayamvars/sw_1/participants/attacker_uid',
    authUid: 'attacker_uid',
    emailVerified: true,
    payload: {
      uid: 'attacker_uid',
      seekerId: 'attacker_uid',
      swayamvarId: 'sw_1',
      hostUid: 'host_uid',
      name: 'Attacker',
      city: 'Mumbai',
      gender: 'Male',
      age: 28,
      maritalStatus: 'Single',
      compatibilityScore: 75,
      status: 'approved',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Unapproved Chat Message Injection',
    operation: 'create',
    path: '/swayamvars/sw_1/messages/msg_1',
    authUid: 'pending_user_uid',
    emailVerified: true,
    payload: {
      swayamvarId: 'sw_1',
      hostUid: 'host_uid',
      senderUid: 'pending_user_uid',
      senderName: 'Pending User',
      senderRole: 'participant',
      text: 'Bypassing host approval',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Second Varmala / Target Overwrite After Varmala Sent',
    operation: 'update',
    path: '/swayamvars/sw_1',
    authUid: 'host_uid',
    emailVerified: true,
    payload: {
      status: 'varmala_sent',
      varmalaTargetUid: 'another_user_uid',
      varmalaTargetName: 'Another User',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Non-Target Third Party Accepting Varmala',
    operation: 'update',
    path: '/swayamvars/sw_1',
    authUid: 'attacker_uid',
    emailVerified: true,
    payload: {
      status: 'varmala_accepted',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Cancelling Marriage After Permanent Lock',
    operation: 'update',
    path: '/swayamvarMarriages/sw_1',
    authUid: 'host_uid',
    emailVerified: true,
    payload: {
      status: 'cancelled',
      cancelledByUid: 'host_uid',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Unlocking or Deleting Permanently Locked Married Profile',
    operation: 'update',
    path: '/seekers/locked_uid',
    authUid: 'locked_uid',
    emailVerified: true,
    payload: {
      maritalStatus: 'Single',
      marriageLocked: false,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Cross-User Seeker Marital Tampering Without Marriage Seal Batch',
    operation: 'update',
    path: '/seekers/victim_uid',
    authUid: 'attacker_uid',
    emailVerified: true,
    payload: {
      maritalStatus: 'Married',
      marriageSealId: 'fake_seal',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 13,
    name: 'Cross-User Online Presence Spoofing',
    operation: 'update',
    path: '/seekers/victim_uid',
    authUid: 'attacker_uid',
    emailVerified: true,
    payload: {
      isOnline: true,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
];
