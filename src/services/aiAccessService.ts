import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';

export const SUPER_ADMIN_EMAIL = 'thongbao.khaithue@gmail.com';

export type AiAccessStatus = 'pending' | 'approved' | 'rejected';

export interface AiAccessRequestRecord {
  uid: string;
  email: string;
  displayName: string;
  note: string;
  status: AiAccessStatus;
  adminNote: string;
  reviewedBy: string;
  requestedAt: string | null;
  updatedAt: string | null;
}

const COLLECTION_NAME = 'aiAccessRequests';

function clampString(val: unknown, maxLen: number): string {
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
}

function timestampToIso(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return null;
}

function sanitizeStatus(val: unknown): AiAccessStatus {
  if (val === 'approved' || val === 'rejected') return val;
  return 'pending';
}

function mapDocToRecord(id: string, data: Record<string, unknown>): AiAccessRequestRecord {
  return {
    uid: typeof data.uid === 'string' && data.uid ? data.uid : id,
    email: String(data.email || ''),
    displayName: String(data.displayName || ''),
    note: String(data.note || ''),
    status: sanitizeStatus(data.status),
    adminNote: String(data.adminNote || ''),
    reviewedBy: String(data.reviewedBy || ''),
    requestedAt: timestampToIso(data.requestedAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

export function isSuperAdminUser(user: User | null | undefined): boolean {
  if (!user || !user.email || !user.emailVerified) return false;
  return user.email.trim().toLowerCase() === SUPER_ADMIN_EMAIL;
}

export async function getMyAiAccessRequest(uid: string): Promise<AiAccessRequestRecord | null> {
  if (!uid) return null;
  const path = `${COLLECTION_NAME}/${uid}`;
  try {
    const snap = await getDoc(doc(db, COLLECTION_NAME, uid));
    if (!snap.exists()) return null;
    return mapDocToRecord(snap.id, snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function submitAiAccessRequest(
  user: User,
  note: string
): Promise<AiAccessRequestRecord> {
  if (!user.email || !user.emailVerified) {
    throw new Error('Tài khoản Google chưa xác minh email nên không thể gửi yêu cầu.');
  }

  const uid = user.uid;
  const path = `${COLLECTION_NAME}/${uid}`;
  const ref = doc(db, COLLECTION_NAME, uid);
  const safeDisplayName = clampString(user.displayName || user.email.split('@')[0], 120);
  const safeNote = clampString(note, 300);

  let existingSnap;
  try {
    existingSnap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (existingSnap.exists()) {
    const existingData = existingSnap.data();
    if (existingData.status === 'approved') {
      return mapDocToRecord(existingSnap.id, existingData);
    }
    try {
      await updateDoc(ref, {
        displayName: safeDisplayName,
        note: safeNote,
        status: 'pending',
        requestedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    try {
      await setDoc(ref, {
        uid,
        email: clampString(user.email, 180),
        displayName: safeDisplayName,
        note: safeNote,
        status: 'pending',
        adminNote: '',
        reviewedBy: '',
        requestedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  const refreshed = await getMyAiAccessRequest(uid);
  return (
    refreshed || {
      uid,
      email: user.email,
      displayName: safeDisplayName,
      note: safeNote,
      status: 'pending',
      adminNote: '',
      reviewedBy: '',
      requestedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
  );
}

export async function listAllAiAccessRequests(): Promise<AiAccessRequestRecord[]> {
  const path = COLLECTION_NAME;
  try {
    const q = query(
      collection(db, COLLECTION_NAME),
      where('status', 'in', ['pending', 'approved', 'rejected']),
      limit(100)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => mapDocToRecord(d.id, d.data()));
    const statusOrder: Record<AiAccessStatus, number> = {
      pending: 0,
      approved: 1,
      rejected: 2,
    };
    items.sort((a, b) => {
      if (statusOrder[a.status] !== statusOrder[b.status]) {
        return statusOrder[a.status] - statusOrder[b.status];
      }
      return (b.requestedAt || '').localeCompare(a.requestedAt || '');
    });
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function reviewAiAccessRequest(
  targetUid: string,
  decision: 'approved' | 'rejected',
  adminNote: string,
  adminEmail: string
): Promise<void> {
  const path = `${COLLECTION_NAME}/${targetUid}`;
  try {
    await updateDoc(doc(db, COLLECTION_NAME, targetUid), {
      status: decision,
      adminNote: clampString(adminNote, 300),
      reviewedBy: clampString(adminEmail, 180),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAiAccessRequest(targetUid: string): Promise<void> {
  const path = `${COLLECTION_NAME}/${targetUid}`;
  try {
    await deleteDoc(doc(db, COLLECTION_NAME, targetUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
