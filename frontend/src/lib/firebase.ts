import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged, type User } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const apiKey = import.meta.env.VITE_FIREBASE_API_KEY;
const hasFirebaseConfig = Boolean(apiKey && apiKey.trim().length > 0);

const firebaseConfig = {
  apiKey: apiKey || 'demo-placeholder',
  authDomain: "clinivue-d321c.firebaseapp.com",
  projectId: "clinivue-d321c",
  storageBucket: "clinivue-d321c.firebasestorage.app",
  messagingSenderId: "91980328524",
  appId: "1:91980328524:web:4de8b772120f36fe2e8ee9"
};

const app = hasFirebaseConfig ? initializeApp(firebaseConfig) : null;
const auth = app ? getAuth(app) : null;
const db = app ? getFirestore(app) : null;
const googleProvider = app ? new GoogleAuthProvider() : null;

const DEMO_USER = {
  uid: 'demo-local-user',
  displayName: 'Demo User',
  email: 'demo@clinivue.local',
  photoURL: '',
} as unknown as User;

export async function signInWithGoogle() {
  if (!auth || !googleProvider) {
    return DEMO_USER;
  }
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function logOut() {
  if (!auth) return;
  await signOut(auth);
}

export function onAuthChange(callback: (user: User | null) => void) {
  if (!auth) {
    callback(DEMO_USER);
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}

export { auth, db };
export type { User };
