// Render's offline owner preview never initialises Firebase or invokes OAuth.
import type { User } from "firebase/auth";
const unavailable = "Google sign-in and cloud sync are disabled in this protected sample preview pending verification.";
export function observeAuthState(callback: (user: User | null) => void): () => void {
  callback(null);
  return () => {};
}
export async function signInWithGoogle(): Promise<never> { throw new Error(unavailable); }
export async function logOut(): Promise<void> {}
