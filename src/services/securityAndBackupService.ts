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
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  AdminPinRecoveryInfo,
  AppState,
  UserBackupMeta,
  UserSecurityConfig,
} from '../types';
import {
  decryptBackupJson,
  encryptBackupJson,
  generatePinSaltHex,
  generateTemporaryRecoveryCode,
  hashActivationCode,
  hashPinWithSalt,
  normalizeActivationCode,
} from '../utils/subscriptionCrypto';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return 0;
}

// =========================================================================
// 1. Per-User App PIN Security & Server-Verified Admin Recovery
// =========================================================================

const SEC_CACHE_KEY_PREFIX = 'alghaith_sec_cfg_v1_';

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

export function readCachedSecurityConfig(uid: string): UserSecurityConfig | null {
  try {
    const raw = localStorage.getItem(`${SEC_CACHE_KEY_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserSecurityConfig;
    if (!parsed || parsed.ownerId !== uid) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedSecurityConfig(uid: string, cfg: UserSecurityConfig | null): void {
  try {
    if (!cfg) {
      localStorage.removeItem(`${SEC_CACHE_KEY_PREFIX}${uid}`);
    } else {
      localStorage.setItem(`${SEC_CACHE_KEY_PREFIX}${uid}`, JSON.stringify(cfg));
    }
  } catch {
    // Ignore localStorage quota/availability errors
  }
}

export async function fetchUserSecurity(uid: string): Promise<UserSecurityConfig | null> {
  const path = `userSecurity/${uid}`;
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  let snap;
  let fetchedFromServer = false;

  try {
    if (isOnline) {
      snap = await withTimeout(getDocFromServer(doc(db, 'userSecurity', uid)), 4500);
      fetchedFromServer = true;
    } else {
      snap = await getDoc(doc(db, 'userSecurity', uid));
    }
  } catch {
    try {
      snap = await getDoc(doc(db, 'userSecurity', uid));
    } catch (err) {
      const cached = readCachedSecurityConfig(uid);
      if (cached) return cached;
      handleFirestoreError(err, OperationType.GET, path);
    }
  }
  if (!snap || !snap.exists()) {
    if (fetchedFromServer) {
      const emptyCfg: UserSecurityConfig = {
        ownerId: uid,
        email: '',
        pinEnabled: false,
        pinHash: '',
        pinSalt: '',
        lastRecoveryTokenHash: '',
        updatedAtMs: 0,
      };
      writeCachedSecurityConfig(uid, emptyCfg);
      return null;
    }
    return readCachedSecurityConfig(uid);
  }
  const d = snap.data();
  const cfg: UserSecurityConfig = {
    ownerId: String(d.ownerId || uid),
    email: String(d.email || ''),
    pinEnabled: Boolean(d.pinEnabled),
    pinHash: String(d.pinHash || ''),
    pinSalt: String(d.pinSalt || ''),
    lastRecoveryTokenHash: String(d.lastRecoveryTokenHash || ''),
    updatedAtMs: toMillis(d.updatedAt),
  };
  writeCachedSecurityConfig(uid, cfg);
  return cfg;
}

export async function saveUserPin(
  user: User,
  newPin: string,
  currentConfig: UserSecurityConfig | null
): Promise<UserSecurityConfig> {
  const cleanPin = newPin.trim();
  const salt = generatePinSaltHex();
  const hash = await hashPinWithSalt(cleanPin, salt);
  const lastRecoveryTokenHash = currentConfig?.lastRecoveryTokenHash || '';

  try {
    await setDoc(doc(db, 'userSecurity', user.uid), {
      ownerId: user.uid,
      email: (user.email || '').slice(0, 200),
      pinEnabled: true,
      pinHash: hash,
      pinSalt: salt,
      lastRecoveryTokenHash,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `userSecurity/${user.uid}`);
  }

  const nextCfg: UserSecurityConfig = {
    ownerId: user.uid,
    email: user.email || '',
    pinEnabled: true,
    pinHash: hash,
    pinSalt: salt,
    lastRecoveryTokenHash,
    updatedAtMs: Date.now(),
  };
  writeCachedSecurityConfig(user.uid, nextCfg);
  return nextCfg;
}

export async function disableUserPin(
  user: User,
  currentConfig: UserSecurityConfig | null
): Promise<UserSecurityConfig> {
  const lastRecoveryTokenHash = currentConfig?.lastRecoveryTokenHash || '';
  try {
    await setDoc(doc(db, 'userSecurity', user.uid), {
      ownerId: user.uid,
      email: (user.email || '').slice(0, 200),
      pinEnabled: false,
      pinHash: '',
      pinSalt: '',
      lastRecoveryTokenHash,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `userSecurity/${user.uid}`);
  }

  const nextCfg: UserSecurityConfig = {
    ownerId: user.uid,
    email: user.email || '',
    pinEnabled: false,
    pinHash: '',
    pinSalt: '',
    lastRecoveryTokenHash,
    updatedAtMs: Date.now(),
  };
  writeCachedSecurityConfig(user.uid, nextCfg);
  return nextCfg;
}

export async function redeemPinRecoveryCode(
  user: User,
  rawToken: string,
  mode: 'new_pin' | 'disable',
  newPin = ''
): Promise<{ ok: true; config: UserSecurityConfig } | { ok: false; message: string }> {
  const normalized = normalizeActivationCode(rawToken);
  if (normalized.length < 6) {
    return { ok: false, message: 'يرجى إدخال رمز الاستعادة المؤقت بشكل صحيح' };
  }

  if (mode === 'new_pin' && (newPin.trim().length < 4 || newPin.trim().length > 8)) {
    return { ok: false, message: 'الرمز السري الجديد يجب أن يكون من 4 إلى 8 خانات' };
  }

  const tokenHash = await hashActivationCode(normalized);
  const tokenRef = doc(db, 'pinRecoveryTokens', tokenHash);
  const secRef = doc(db, 'userSecurity', user.uid);

  let tokenSnap;
  try {
    tokenSnap = await getDocFromServer(tokenRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `pinRecoveryTokens/${tokenHash}`);
  }

  if (!tokenSnap.exists()) {
    return { ok: false, message: 'رمز الاستعادة المؤقت غير صحيح أو غير موجود' };
  }

  const data = tokenSnap.data();
  if (data.uid !== user.uid) {
    return { ok: false, message: 'هذا الرمز المؤقت غير مخصص لهذا الحساب' };
  }
  if (data.status !== 'active') {
    return { ok: false, message: 'تم استخدام رمز الاستعادة المؤقت من قبل أو تم إيقافه' };
  }
  const expiresAtMs = toMillis(data.expiresAt);
  if (expiresAtMs <= Date.now()) {
    return { ok: false, message: 'انتهت صلاحية رمز الاستعادة المؤقت، اطلب رمزاً جديداً من الإدارة' };
  }

  let nextPinHash = '';
  let nextPinSalt = '';
  if (mode === 'new_pin') {
    nextPinSalt = generatePinSaltHex();
    nextPinHash = await hashPinWithSalt(newPin.trim(), nextPinSalt);
  }

  const batch = writeBatch(db);
  batch.update(tokenRef, {
    status: 'used',
    usedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(secRef, {
    ownerId: user.uid,
    email: (user.email || '').slice(0, 200),
    pinEnabled: mode === 'new_pin',
    pinHash: nextPinHash,
    pinSalt: nextPinSalt,
    lastRecoveryTokenHash: tokenHash,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `pinRecoveryTokens/${tokenHash}`);
  }

  const nextConfig: UserSecurityConfig = {
    ownerId: user.uid,
    email: user.email || '',
    pinEnabled: mode === 'new_pin',
    pinHash: nextPinHash,
    pinSalt: nextPinSalt,
    lastRecoveryTokenHash: tokenHash,
    updatedAtMs: Date.now(),
  };
  writeCachedSecurityConfig(user.uid, nextConfig);

  return {
    ok: true,
    config: nextConfig,
  };
}

// =========================================================================
// 2. Admin Temporary PIN Recovery Management
// =========================================================================

export async function fetchAdminPinRecoveries(): Promise<Map<string, AdminPinRecoveryInfo>> {
  let snap;
  try {
    snap = await getDocs(query(collection(db, 'adminPinRecovery'), limit(250)));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'adminPinRecovery');
  }

  const map = new Map<string, AdminPinRecoveryInfo>();
  snap.forEach((d) => {
    const x = d.data();
    const uid = String(x.uid || d.id);
    map.set(uid, {
      uid,
      email: String(x.email || ''),
      subscriberName: String(x.subscriberName || ''),
      tokenPlain: String(x.tokenPlain || ''),
      tokenHash: String(x.tokenHash || ''),
      status: (x.status === 'used' || x.status === 'revoked' ? x.status : 'active') as
        | 'active'
        | 'used'
        | 'revoked',
      expiresAtMs: toMillis(x.expiresAt),
      createdAtMs: toMillis(x.createdAt),
    });
  });
  return map;
}

export async function createAdminPinRecoveryToken(
  uid: string,
  email: string,
  subscriberName: string,
  ttlMinutes = 15
): Promise<AdminPinRecoveryInfo> {
  const safeMinutes = Math.max(5, Math.min(60, Math.round(ttlMinutes)));
  const tokenPlain = generateTemporaryRecoveryCode();
  const tokenHash = await hashActivationCode(tokenPlain);
  const nowMs = Date.now();
  const expiresAtMs = nowMs + safeMinutes * 60 * 1000;
  const expiresAtTs = Timestamp.fromMillis(expiresAtMs);
  const cleanEmail = email.trim().slice(0, 200);
  const cleanName = subscriberName.trim().slice(0, 120);

  const batch = writeBatch(db);
  batch.set(doc(db, 'adminPinRecovery', uid), {
    uid,
    email: cleanEmail,
    subscriberName: cleanName,
    tokenPlain,
    tokenHash,
    status: 'active',
    expiresAt: expiresAtTs,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'pinRecoveryTokens', tokenHash), {
    tokenHash,
    uid,
    email: cleanEmail,
    status: 'active',
    expiresAt: expiresAtTs,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `adminPinRecovery/${uid}`);
  }

  return {
    uid,
    email: cleanEmail,
    subscriberName: cleanName,
    tokenPlain,
    tokenHash,
    status: 'active',
    expiresAtMs,
    createdAtMs: nowMs,
  };
}

// =========================================================================
// 3. Encrypted Per-Email Cloud Backup & Auto-Sync
// =========================================================================

const LOCAL_BACKUP_KEY_PREFIX = 'alghaith_enc_backup_v1_';
const LOCAL_BACKUP_META_PREFIX = 'alghaith_backup_meta_v1_';

export function readCachedBackupMeta(uid: string): UserBackupMeta | null {
  try {
    const raw = localStorage.getItem(`${LOCAL_BACKUP_META_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserBackupMeta;
    if (!parsed || parsed.ownerId !== uid) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedBackupMeta(uid: string, meta: UserBackupMeta | null): void {
  try {
    if (!meta) {
      localStorage.removeItem(`${LOCAL_BACKUP_META_PREFIX}${uid}`);
    } else {
      localStorage.setItem(`${LOCAL_BACKUP_META_PREFIX}${uid}`, JSON.stringify(meta));
    }
  } catch {
    // Ignore localStorage errors
  }
}

export async function fetchUserBackupMeta(uid: string): Promise<UserBackupMeta | null> {
  const path = `userBackups/${uid}`;
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  if (!isOnline) {
    return readCachedBackupMeta(uid);
  }
  let snap;
  try {
    snap = await withTimeout(getDoc(doc(db, 'userBackups', uid)), 4500);
  } catch (err) {
    const cached = readCachedBackupMeta(uid);
    if (cached) return cached;
    handleFirestoreError(err, OperationType.GET, path);
  }
  if (!snap.exists()) return readCachedBackupMeta(uid);
  const d = snap.data();
  const meta: UserBackupMeta = {
    ownerId: String(d.ownerId || uid),
    email: String(d.email || ''),
    autoSyncEnabled: Boolean(d.autoSyncEnabled),
    ordersCount: Number(d.ordersCount) || 0,
    suppliersCount: Number(d.suppliersCount) || 0,
    paymentsCount: Number(d.paymentsCount) || 0,
    updatedAtMs: toMillis(d.updatedAt),
  };
  writeCachedBackupMeta(uid, meta);
  return meta;
}

export async function saveEncryptedUserBackup(
  user: User,
  state: AppState,
  autoSyncEnabled: boolean
): Promise<{ meta: UserBackupMeta; trimmedImages: boolean }> {
  const email = user.email || '';
  let trimmedImages = false;
  let payloadJson = JSON.stringify(state);
  let encrypted = await encryptBackupJson(payloadJson, user.uid, email);

  if (encrypted.ciphertext.length > 880000) {
    trimmedImages = true;
    const stripped: AppState = {
      ...state,
      orders: state.orders.map((o) => ({ ...o, imageUrl: undefined })),
      payments: state.payments.map((p) => ({ ...p, documentImage: undefined })),
    };
    payloadJson = JSON.stringify(stripped);
    encrypted = await encryptBackupJson(payloadJson, user.uid, email);
  }

  const ordersCount = new Set(state.orders.map((o) => o.orderNo)).size;
  const suppliersCount = state.suppliers.length;
  const paymentsCount = state.payments.length;

  try {
    await setDoc(doc(db, 'userBackups', user.uid), {
      ownerId: user.uid,
      email: email.slice(0, 200),
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      salt: encrypted.salt,
      version: 1,
      autoSyncEnabled,
      ordersCount,
      suppliersCount,
      paymentsCount,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `userBackups/${user.uid}`);
  }

  // Also cache encrypted snapshot locally so data stays safe offline on device
  try {
    localStorage.setItem(
      `${LOCAL_BACKUP_KEY_PREFIX}${user.uid}`,
      JSON.stringify({
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        salt: encrypted.salt,
        email,
        updatedAtMs: Date.now(),
      })
    );
  } catch {
    // Ignore local quota limits
  }

  const nextMeta: UserBackupMeta = {
    ownerId: user.uid,
    email,
    autoSyncEnabled,
    ordersCount,
    suppliersCount,
    paymentsCount,
    updatedAtMs: Date.now(),
  };
  writeCachedBackupMeta(user.uid, nextMeta);

  return {
    trimmedImages,
    meta: nextMeta,
  };
}

export async function restoreEncryptedUserBackup(
  user: User
): Promise<{ state: AppState; meta: UserBackupMeta } | null> {
  const path = `userBackups/${user.uid}`;
  let snap;
  try {
    snap = await getDocFromServer(doc(db, 'userBackups', user.uid));
  } catch {
    try {
      snap = await getDoc(doc(db, 'userBackups', user.uid));
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, path);
    }
  }

  if (!snap.exists()) return null;
  const d = snap.data();
  const backupEmail = String(d.email || user.email || '');
  const plain = await decryptBackupJson(
    String(d.ciphertext || ''),
    String(d.iv || ''),
    String(d.salt || ''),
    user.uid,
    backupEmail
  );
  const parsed = JSON.parse(plain) as Partial<AppState>;
  const restoredState: AppState = {
    orders: Array.isArray(parsed.orders) ? parsed.orders : [],
    suppliers: Array.isArray(parsed.suppliers) ? parsed.suppliers : [],
    shippingCompanies: Array.isArray(parsed.shippingCompanies) ? parsed.shippingCompanies : [],
    payments: Array.isArray(parsed.payments) ? parsed.payments : [],
    modifications: Array.isArray(parsed.modifications) ? parsed.modifications : [],
    returns: Array.isArray(parsed.returns) ? parsed.returns : [],
    manualCashbox: Array.isArray(parsed.manualCashbox) ? parsed.manualCashbox : [],
    openingCashBalance: Number(parsed.openingCashBalance) || 0,
  };

  return {
    state: restoredState,
    meta: {
      ownerId: String(d.ownerId || user.uid),
      email: backupEmail,
      autoSyncEnabled: Boolean(d.autoSyncEnabled),
      ordersCount: Number(d.ordersCount) || 0,
      suppliersCount: Number(d.suppliersCount) || 0,
      paymentsCount: Number(d.paymentsCount) || 0,
      updatedAtMs: toMillis(d.updatedAt),
    },
  };
}
