// Security rules verification specification for the "Dirty Dozen" payloads.
// Intended to be run with @firebase/rules-unit-testing against the Firestore emulator.
export const dirtyDozenCases = [
  { id: 1, name: "Unauthenticated read of /users/alice/holdings/SCOM", expected: "PERMISSION_DENIED" },
  { id: 2, name: "Unverified email user writing /users/alice/holdings/SCOM", expected: "PERMISSION_DENIED" },
  { id: 3, name: "Bob reading /users/alice/profile/info", expected: "PERMISSION_DENIED" },
  { id: 4, name: "Bob creating /users/alice/holdings/SCOM with ownerId=bob", expected: "PERMISSION_DENIED" },
  { id: 5, name: "Alice creating /users/alice/holdings/SCOM with spoofed ownerId=bob", expected: "PERMISSION_DENIED" },
  { id: 6, name: "Alice creating /users/alice/holdings/SCOM with ghost field isAdmin=true", expected: "PERMISSION_DENIED" },
  { id: 7, name: "Alice creating /users/alice/flows/f1 with client past createdAt", expected: "PERMISSION_DENIED" },
  { id: 8, name: "Alice updating /users/alice/holdings/SCOM to mutate createdAt or ownerId", expected: "PERMISSION_DENIED" },
  { id: 9, name: "Alice updating /users/alice/holdings/SCOM with shares=-50 or note>300 chars", expected: "PERMISSION_DENIED" },
  { id: 10, name: "Alice creating /users/alice/flows/f2 with invalid kind=delete_all", expected: "PERMISSION_DENIED" },
  { id: 11, name: "Alice writing /users/alice/financials/<200-char-id>", expected: "PERMISSION_DENIED" },
  { id: 12, name: "Bob listing /users/alice/statements", expected: "PERMISSION_DENIED" },
] as const;
