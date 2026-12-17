import emailjs from '@emailjs/browser';
import { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { SupportMessageRecord } from '../types';

const ADMIN_INBOX_EMAIL = 'akram2021kimo@gmail.com';

const EMAILJS_SERVICE_ID = 'service_jkwn57e';
const EMAILJS_TEMPLATE_ID = 'template_nejv8nj';
const EMAILJS_PUBLIC_KEY = 'QxKu8IJZmeEt274_f';

// Initialize EmailJS public key once
try {
  emailjs.init({ publicKey: EMAILJS_PUBLIC_KEY });
} catch {
  // fallback init
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

export async function sendSupportContactMessage(
  user: User,
  rawMessage: string
): Promise<void> {
  const cleanMessage = rawMessage.trim().slice(0, 2000);
  if (!cleanMessage) {
    throw new Error('empty_message');
  }

  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  if (!isOnline) {
    throw new Error('offline');
  }

  const messageId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const senderEmail = (user.email || '').trim().slice(0, 200);
  const senderName = (user.displayName || user.email || 'مستخدم حسابات سلة').trim().slice(0, 120);
  const title = `رسالة دعم من تطبيق حسابات سلة (${senderName})`;

  // 1. Persist message in Firestore supportMessages collection first so Admin Inbox always receives it
  try {
    await setDoc(doc(db, 'supportMessages', messageId), {
      id: messageId,
      ownerId: user.uid,
      senderEmail,
      senderName,
      recipientEmail: ADMIN_INBOX_EMAIL,
      message: cleanMessage,
      status: 'new',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `supportMessages/${messageId}`);
  }

  // 2. Send instant email via EmailJS (Service ID, Template ID, Public Key)
  try {
    await emailjs.send(
      EMAILJS_SERVICE_ID,
      EMAILJS_TEMPLATE_ID,
      {
        title: title,
        name: senderName,
        email: senderEmail || 'no-reply@hesabat-salla.app',
        message: cleanMessage,
        recipient: ADMIN_INBOX_EMAIL,
      },
      { publicKey: EMAILJS_PUBLIC_KEY }
    );
  } catch (err) {
    console.error('EmailJS send failed:', err);
    throw new Error('emailjs_failed');
  }
}

export async function fetchAdminSupportMessages(): Promise<SupportMessageRecord[]> {
  try {
    const q = query(
      collection(db, 'supportMessages'),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        ownerId: String(data.ownerId || ''),
        senderEmail: String(data.senderEmail || ''),
        senderName: String(data.senderName || ''),
        recipientEmail: String(data.recipientEmail || ADMIN_INBOX_EMAIL),
        message: String(data.message || ''),
        status: data.status === 'read' ? 'read' : 'new',
        createdAtMs: toMillis(data.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'supportMessages');
  }
}

export async function markSupportMessageRead(messageId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'supportMessages', messageId), {
      status: 'read',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `supportMessages/${messageId}`);
  }
}
