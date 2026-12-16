import { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { AdminCodeRow, CodeStatus, UserSubscription } from '../types';
import {
  generateStrongActivationCode,
  hashActivationCode,
  normalizeActivationCode,
} from '../utils/subscriptionCrypto';

export const ADMIN_PRIMARY_EMAIL = 'akram2021kimo@gmail.com';

function toMillis(val: unknown): number | null {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return null;
}

const SUB_CACHE_KEY_PREFIX = 'alghaith_sub_cache_v1_';
const ADMIN_CACHE_KEY_PREFIX = 'alghaith_admin_cache_v1_';

interface CachedAdminRecord {
  uid: string;
  email: string;
  isAdmin: boolean;
  verifiedAtMs: number;
}

function withTimeout<T>(promise: Promise<T>, ms = 4500): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export function readCachedAdminStatus(uid: string): boolean {
  try {
    const raw = localStorage.getItem(`${ADMIN_CACHE_KEY_PREFIX}${uid}`);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<CachedAdminRecord>;
    return Boolean(parsed && parsed.uid === uid && parsed.isAdmin === true);
  } catch {
    return false;
  }
}

function writeCachedAdminStatus(user: User, isAdmin: boolean): void {
  try {
    if (!isAdmin) {
      localStorage.removeItem(`${ADMIN_CACHE_KEY_PREFIX}${user.uid}`);
    } else {
      const record: CachedAdminRecord = {
        uid: user.uid,
        email: (user.email || '').toLowerCase(),
        isAdmin: true,
        verifiedAtMs: Date.now(),
      };
      localStorage.setItem(`${ADMIN_CACHE_KEY_PREFIX}${user.uid}`, JSON.stringify(record));
    }
  } catch {
    // Ignore localStorage quota/availability errors
  }
}

export function readCachedSubscription(uid: string): UserSubscription | null {
  try {
    const raw = localStorage.getItem(`${SUB_CACHE_KEY_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserSubscription;
    if (!parsed || parsed.uid !== uid) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedSubscription(uid: string, sub: UserSubscription | null): void {
  try {
    if (!sub) {
      localStorage.removeItem(`${SUB_CACHE_KEY_PREFIX}${uid}`);
    } else {
      localStorage.setItem(`${SUB_CACHE_KEY_PREFIX}${uid}`, JSON.stringify(sub));
    }
  } catch {
    // Ignore localStorage quota/availability errors
  }
}

export function clearUserOfflineAccessCache(uid: string | null | undefined): void {
  if (!uid) return;
  try {
    localStorage.removeItem(`${ADMIN_CACHE_KEY_PREFIX}${uid}`);
    localStorage.removeItem(`${SUB_CACHE_KEY_PREFIX}${uid}`);
  } catch {
    // Ignore localStorage errors
  }
}

export function evaluateSubscriptionObject(
  sub: UserSubscription,
  deviceId: string
): SubscriptionCheckResult {
  if (sub.status === 'revoked') {
    return { subscription: sub, accessGranted: false, lockReason: 'revoked' };
  }
  if (sub.expiresAtMs <= Date.now()) {
    return { subscription: sub, accessGranted: false, lockReason: 'expired' };
  }
  if (sub.deviceId !== '' && sub.deviceId !== deviceId) {
    return { subscription: sub, accessGranted: false, lockReason: 'device_mismatch' };
  }
  return { subscription: sub, accessGranted: true, lockReason: 'none' };
}

export async function checkUserIsAdmin(user: User | null): Promise<boolean> {
  if (!user) return false;

  const isPrimaryAdminEmail =
    user.email?.toLowerCase() === ADMIN_PRIMARY_EMAIL && Boolean(user.emailVerified);
  if (isPrimaryAdminEmail) {
    writeCachedAdminStatus(user, true);
    return true;
  }

  // If offline and already verified locally as admin for this UID, grant immediately
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  const cachedAdmin = readCachedAdminStatus(user.uid);
  if (!isOnline && cachedAdmin) {
    return true;
  }

  if (!user.emailVerified) {
    return false;
  }

  let snap;
  let fetchedFromServer = false;
  try {
    if (isOnline) {
      snap = await withTimeout(getDocFromServer(doc(db, 'admins', user.uid)), 4500);
      fetchedFromServer = true;
    } else {
      snap = await getDoc(doc(db, 'admins', user.uid));
    }
  } catch {
    try {
      snap = await getDoc(doc(db, 'admins', user.uid));
    } catch {
      return cachedAdmin;
    }
  }

  if (snap && snap.exists()) {
    writeCachedAdminStatus(user, true);
    return true;
  }

  if (fetchedFromServer) {
    writeCachedAdminStatus(user, false);
    return false;
  }

  return cachedAdmin;
}

export interface SubscriptionCheckResult {
  subscription: UserSubscription | null;
  accessGranted: boolean;
  lockReason: 'none' | 'expired' | 'revoked' | 'device_mismatch' | 'unverified';
}

export async function verifyUserSubscription(
  user: User,
  deviceId: string
): Promise<SubscriptionCheckResult> {
  if (!user.emailVerified) {
    const cached = readCachedSubscription(user.uid);
    const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
    if (!isOnline && cached) {
      return evaluateSubscriptionObject(cached, deviceId);
    }
    return { subscription: null, accessGranted: false, lockReason: 'unverified' };
  }

  const subPath = `subscriptions/${user.uid}`;
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  let snap;
  let fetchedFromServer = false;

  try {
    if (isOnline) {
      snap = await withTimeout(getDocFromServer(doc(db, 'subscriptions', user.uid)), 4500);
      fetchedFromServer = true;
    } else {
      snap = await getDoc(doc(db, 'subscriptions', user.uid));
    }
  } catch {
    try {
      snap = await getDoc(doc(db, 'subscriptions', user.uid));
    } catch (err) {
      const cached = readCachedSubscription(user.uid);
      if (cached) {
        return evaluateSubscriptionObject(cached, deviceId);
      }
      if (!isOnline) {
        return { subscription: null, accessGranted: false, lockReason: 'none' };
      }
      handleFirestoreError(err, OperationType.GET, subPath);
    }
  }

  if (!snap || !snap.exists()) {
    if (fetchedFromServer) {
      writeCachedSubscription(user.uid, null);
      return { subscription: null, accessGranted: false, lockReason: 'none' };
    }
    const cached = readCachedSubscription(user.uid);
    if (cached) {
      return evaluateSubscriptionObject(cached, deviceId);
    }
    return { subscription: null, accessGranted: false, lockReason: 'none' };
  }

  const data = snap.data();
  const sub: UserSubscription = {
    uid: String(data.uid || user.uid),
    email: String(data.email || ''),
    deviceId: String(data.deviceId || ''),
    activeCodeHash: String(data.activeCodeHash || ''),
    status: data.status === 'revoked' ? 'revoked' : 'active',
    subscriberName: String(data.subscriberName || ''),
    activatedAtMs: toMillis(data.activatedAt) || 0,
    expiresAtMs: toMillis(data.expiresAt) || 0,
    updatedAtMs: toMillis(data.updatedAt) || 0,
  };

  if (sub.status === 'revoked') {
    writeCachedSubscription(user.uid, sub);
    return { subscription: sub, accessGranted: false, lockReason: 'revoked' };
  }

  if (sub.expiresAtMs <= Date.now()) {
    writeCachedSubscription(user.uid, sub);
    return { subscription: sub, accessGranted: false, lockReason: 'expired' };
  }

  // If admin unbound the device (deviceId === ''), re-bind to current device
  if (sub.deviceId === '') {
    const updatePromise = updateDoc(doc(db, 'subscriptions', user.uid), {
      deviceId,
      email: user.email || sub.email,
      updatedAt: serverTimestamp(),
    });
    if (isOnline) {
      try {
        await withTimeout(updatePromise, 4500);
      } catch {
        // Offline or network timeout: local binding proceeds and Firestore syncs when online
      }
    } else {
      void updatePromise.catch(() => {});
    }
    sub.deviceId = deviceId;
  } else if (sub.deviceId !== deviceId) {
    writeCachedSubscription(user.uid, sub);
    return { subscription: sub, accessGranted: false, lockReason: 'device_mismatch' };
  }

  writeCachedSubscription(user.uid, sub);
  return { subscription: sub, accessGranted: true, lockReason: 'none' };
}

export async function redeemActivationCode(
  user: User,
  rawCode: string,
  deviceId: string
): Promise<{ ok: true; subscription: UserSubscription } | { ok: false; message: string }> {
  const normalized = normalizeActivationCode(rawCode);
  if (normalized.length < 6) {
    return { ok: false, message: 'يرجى إدخال كود تفعيل صحيح' };
  }

  const codeHash = await hashActivationCode(normalized);
  const codeRef = doc(db, 'activationCodes', codeHash);
  const subRef = doc(db, 'subscriptions', user.uid);

  let codeSnap;
  try {
    codeSnap = await getDocFromServer(codeRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `activationCodes/${codeHash}`);
  }

  if (!codeSnap.exists()) {
    return { ok: false, message: 'كود التفعيل غير صحيح أو غير موجود' };
  }

  const codeData = codeSnap.data();
  if (codeData.status === 'revoked') {
    return { ok: false, message: 'تم إيقاف هذا الكود من قبل الإدارة' };
  }
  if (codeData.status === 'used' || codeData.assignedUid || codeData.boundDeviceId) {
    return { ok: false, message: 'هذا الكود مستخدم بالفعل على جهاز أو حساب آخر' };
  }

  const durationDays = Math.max(1, Math.min(3650, Number(codeData.durationDays) || 30));
  const nowMs = Date.now();
  const expiresAtMs = nowMs + durationDays * 24 * 60 * 60 * 1000;
  const expiresAtTs = Timestamp.fromMillis(expiresAtMs);
  const subscriberName = String(codeData.subscriberName || user.displayName || user.email || '');

  const batch = writeBatch(db);
  batch.update(codeRef, {
    status: 'used',
    assignedUid: user.uid,
    assignedEmail: user.email || '',
    boundDeviceId: deviceId,
    activatedAt: serverTimestamp(),
    expiresAt: expiresAtTs,
    updatedAt: serverTimestamp(),
  });

  batch.set(subRef, {
    uid: user.uid,
    email: user.email || '',
    deviceId,
    activeCodeHash: codeHash,
    status: 'active',
    subscriberName,
    activatedAt: serverTimestamp(),
    expiresAt: expiresAtTs,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `activationCodes/${codeHash}`);
  }

  const newSub: UserSubscription = {
    uid: user.uid,
    email: user.email || '',
    deviceId,
    activeCodeHash: codeHash,
    status: 'active',
    subscriberName,
    activatedAtMs: nowMs,
    expiresAtMs,
    updatedAtMs: nowMs,
  };
  writeCachedSubscription(user.uid, newSub);

  return {
    ok: true,
    subscription: newSub,
  };
}

// =========================================================================
// Admin Panel Operations (enforced server-side by Firestore Security Rules)
// =========================================================================

export async function fetchAdminCodesList(): Promise<AdminCodeRow[]> {
  let adminSnap;
  let activationSnap;
  try {
    [adminSnap, activationSnap] = await Promise.all([
      getDocs(query(collection(db, 'adminCodes'), limit(250))),
      getDocs(query(collection(db, 'activationCodes'), limit(250))),
    ]);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'adminCodes');
  }

  const activationMap = new Map<string, Record<string, unknown>>();
  activationSnap.forEach((d) => {
    activationMap.set(d.id, d.data());
  });

  // Also check subscriptions for latest deviceId / expiresAt state
  const subsMap = new Map<string, Record<string, unknown>>();
  try {
    const subsSnap = await getDocs(query(collection(db, 'subscriptions'), limit(250)));
    subsSnap.forEach((d) => subsMap.set(d.id, d.data()));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'subscriptions');
  }

  const rows: AdminCodeRow[] = [];
  adminSnap.forEach((d) => {
    const aData = d.data();
    const act = activationMap.get(d.id) || {};
    const assignedUid = String(act.assignedUid || '');
    const sub = assignedUid ? subsMap.get(assignedUid) : undefined;

    const status = ((act.status as CodeStatus) ||
      (aData.status as CodeStatus) ||
      'active') as CodeStatus;

    const expiresAtMs =
      (sub && toMillis(sub.expiresAt)) || toMillis(act.expiresAt) || null;
    const boundDeviceId =
      sub && typeof sub.deviceId === 'string'
        ? sub.deviceId
        : String(act.boundDeviceId || '');

    rows.push({
      codeHash: d.id,
      codePlain: String(aData.codePlain || ''),
      subscriberName: String(aData.subscriberName || act.subscriberName || ''),
      durationDays: Number(aData.durationDays || act.durationDays || 30),
      status:
        sub && sub.status === 'revoked'
          ? 'revoked'
          : status,
      assignedUid,
      assignedEmail: String(act.assignedEmail || (sub ? sub.email : '') || ''),
      boundDeviceId,
      activatedAtMs: toMillis(act.activatedAt),
      expiresAtMs,
      createdAtMs: toMillis(aData.createdAt) || 0,
    });
  });

  return rows.sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export async function createActivationCode(
  subscriberName: string,
  durationDays: number
): Promise<{ codePlain: string; codeHash: string }> {
  const days = Math.max(1, Math.min(3650, Math.round(Number(durationDays) || 30)));
  const cleanName = subscriberName.trim().slice(0, 120);
  const codePlain = generateStrongActivationCode();
  const codeHash = await hashActivationCode(codePlain);

  const batch = writeBatch(db);
  batch.set(doc(db, 'adminCodes', codeHash), {
    codeHash,
    codePlain,
    subscriberName: cleanName,
    durationDays: days,
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'activationCodes', codeHash), {
    codeHash,
    durationDays: days,
    status: 'active',
    assignedUid: '',
    assignedEmail: '',
    boundDeviceId: '',
    subscriberName: cleanName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `adminCodes/${codeHash}`);
  }

  return { codePlain, codeHash };
}

export async function extendCodeAndSubscription(
  row: AdminCodeRow,
  extraDays: number
): Promise<void> {
  const days = Math.max(1, Math.min(3650, Math.round(extraDays)));
  const batch = writeBatch(db);

  if (row.assignedUid) {
    const baseMs = Math.max(row.expiresAtMs || 0, Date.now());
    const nextExpiresAt = Timestamp.fromMillis(baseMs + days * 24 * 60 * 60 * 1000);
    batch.update(doc(db, 'subscriptions', row.assignedUid), {
      status: 'active',
      expiresAt: nextExpiresAt,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'activationCodes', row.codeHash), {
      status: 'used',
      expiresAt: nextExpiresAt,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'adminCodes', row.codeHash), {
      status: 'used',
      updatedAt: serverTimestamp(),
    });
  } else {
    const nextDuration = Math.min(3650, row.durationDays + days);
    batch.update(doc(db, 'activationCodes', row.codeHash), {
      durationDays: nextDuration,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'adminCodes', row.codeHash), {
      durationDays: nextDuration,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `activationCodes/${row.codeHash}`);
  }
}

export async function setCodeAndSubscriptionStatus(
  row: AdminCodeRow,
  action: 'revoke' | 'reactivate'
): Promise<void> {
  const batch = writeBatch(db);
  if (action === 'revoke') {
    batch.update(doc(db, 'adminCodes', row.codeHash), {
      status: 'revoked',
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'activationCodes', row.codeHash), {
      status: 'revoked',
      updatedAt: serverTimestamp(),
    });
    if (row.assignedUid) {
      batch.update(doc(db, 'subscriptions', row.assignedUid), {
        status: 'revoked',
        updatedAt: serverTimestamp(),
      });
    }
  } else {
    const targetCodeStatus: CodeStatus = row.assignedUid ? 'used' : 'active';
    batch.update(doc(db, 'adminCodes', row.codeHash), {
      status: targetCodeStatus,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'activationCodes', row.codeHash), {
      status: targetCodeStatus,
      updatedAt: serverTimestamp(),
    });
    if (row.assignedUid) {
      batch.update(doc(db, 'subscriptions', row.assignedUid), {
        status: 'active',
        updatedAt: serverTimestamp(),
      });
    }
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `adminCodes/${row.codeHash}`);
  }
}

export async function unbindSubscriberDevice(row: AdminCodeRow): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'activationCodes', row.codeHash), {
    boundDeviceId: '',
    updatedAt: serverTimestamp(),
  });
  if (row.assignedUid) {
    batch.update(doc(db, 'subscriptions', row.assignedUid), {
      deviceId: '',
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `subscriptions/${row.assignedUid || row.codeHash}`);
  }
}

const UPDATE_CONTROL_COLLECTION = 'appConfig';
const UPDATE_CONTROL_DOC_ID = 'updateControl';

export interface AppUpdateControlInfo {
  updatesEnabled: boolean;
  latestVersion: string;
  releaseNotes: string;
  apkDownloadUrl: string;
  updatedAtMs: number;
}

export async function fetchAppUpdateControl(): Promise<AppUpdateControlInfo> {
  const ref = doc(db, UPDATE_CONTROL_COLLECTION, UPDATE_CONTROL_DOC_ID);
  const snap = await withTimeout(getDocFromServer(ref), 5000);
  if (!snap.exists()) {
    return {
      updatesEnabled: false,
      latestVersion: '',
      releaseNotes: '',
      apkDownloadUrl: '',
      updatedAtMs: 0,
    };
  }
  const data = snap.data();
  return {
    updatesEnabled: Boolean(data.updatesEnabled),
    latestVersion: typeof data.latestVersion === 'string' ? data.latestVersion.trim() : '',
    releaseNotes: typeof data.releaseNotes === 'string' ? data.releaseNotes.trim() : '',
    apkDownloadUrl: typeof data.apkDownloadUrl === 'string' ? data.apkDownloadUrl.trim() : '',
    updatedAtMs: toMillis(data.updatedAt) || 0,
  };
}

export async function saveAppUpdateControl(input: {
  updatesEnabled: boolean;
  latestVersion?: string;
  releaseNotes?: string;
  apkDownloadUrl?: string;
}): Promise<AppUpdateControlInfo> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Authentication required');
  }
  const cleanVersion = (input.latestVersion || '').trim().slice(0, 32);
  const cleanNotes = (input.releaseNotes || '').trim().slice(0, 400);
  const rawApkUrl = (input.apkDownloadUrl || '').trim().slice(0, 500);
  if (rawApkUrl && !rawApkUrl.startsWith('https://')) {
    throw new Error('يجب أن يبدأ رابط ملف التحديث بـ https://');
  }
  const enabled = Boolean(input.updatesEnabled);

  const ref = doc(db, UPDATE_CONTROL_COLLECTION, UPDATE_CONTROL_DOC_ID);
  try {
    await setDoc(ref, {
      updatesEnabled: enabled,
      latestVersion: cleanVersion,
      releaseNotes: cleanNotes,
      apkDownloadUrl: rawApkUrl,
      updatedByUid: currentUser.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `${UPDATE_CONTROL_COLLECTION}/${UPDATE_CONTROL_DOC_ID}`
    );
  }
  return {
    updatesEnabled: enabled,
    latestVersion: cleanVersion,
    releaseNotes: cleanNotes,
    apkDownloadUrl: rawApkUrl,
    updatedAtMs: Date.now(),
  };
}

export async function fetchAppUpdatesEnabled(): Promise<boolean> {
  const info = await fetchAppUpdateControl();
  return info.updatesEnabled;
}

export async function setAppUpdatesEnabled(enabled: boolean): Promise<boolean> {
  const current = await fetchAppUpdateControl().catch(() => ({
    updatesEnabled: false,
    latestVersion: '',
    releaseNotes: '',
    apkDownloadUrl: '',
    updatedAtMs: 0,
  }));
  const saved = await saveAppUpdateControl({
    updatesEnabled: enabled,
    latestVersion: current.latestVersion,
    releaseNotes: current.releaseNotes,
    apkDownloadUrl: current.apkDownloadUrl,
  });
  return saved.updatesEnabled;
}

export { limit };
