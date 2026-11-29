import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';

export const INSTRUCTOR_EMAIL = 'pascua.stephen.va@gmail.com';
export const ALLOWED_STUDENT_DOMAIN = '@gmail.com';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyCuOytyLB6G4Wb0kLsDBSvdcc-2cICFWHU',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'prompt-engineering-studio-2026.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'prompt-engineering-studio-2026',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'prompt-engineering-studio-2026.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '873508860855',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:873508860855:web:0c5fe2fb0f3b6df1e4ee32',
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isInstructorEmail(email?: string | null): boolean {
  return (email || '').trim().toLowerCase() === INSTRUCTOR_EMAIL;
}

export function isAllowedStudentEmail(email?: string | null): boolean {
  const normalized = (email || '').trim().toLowerCase();
  return normalized.endsWith(ALLOWED_STUDENT_DOMAIN) && normalized.length > ALLOWED_STUDENT_DOMAIN.length;
}

// Startup Firestore connectivity check (catches misconfigured or offline setups early)
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();
