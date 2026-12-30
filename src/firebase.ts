import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import firebaseConfig from "../firebase-applet-config.json";

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

// Always pass firestoreDatabaseId explicitly rather than defaulting to '(default)'
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function logOut() {
  return signOut(auth);
}

// Only same-origin application APIs receive the Firebase ID token.
export async function authorizedFetch(path: string, init: RequestInit = {}): Promise<Response> {
  if (!path.startsWith("/api/") || path.startsWith("//")) throw new Error("Invalid API path");
  const u = auth.currentUser;
  if (!u) throw new Error("Google sign-in required.");
  const token = await u.getIdToken();
  if (auth.currentUser !== u) throw new Error("Account changed.");
  const headers = new Headers(init.headers);
  headers.set("Authorization", "Bearer " + token);
  return fetch(path, {...init, headers, redirect:"error", cache:"no-store"});
}
