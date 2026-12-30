import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import type { User } from "firebase/auth";
import { db, auth } from "../firebase.ts";
import { handleFirestoreError, OperationType } from "../firestoreErrors.ts";
import {
  DATE_REGEX,
  TICKER_REGEX,
  type CompanyStatement,
  type FinancialRecord,
  type Holding,
  type ProjectFlow,
} from "../types.ts";
import { sanitizeRecordId } from "./finance.ts";

function assertTicker(raw: string): string {
  const ticker = raw.trim().toUpperCase();
  if (!TICKER_REGEX.test(ticker)) {
    throw new Error("Enter a valid 2–10 letter NSE ticker (e.g. SCOM).");
  }
  return ticker;
}

export async function syncUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}/profile/info`;
  const ref = doc(db, "users", user.uid, "profile", "info");
  try {
    const snap = await getDoc(ref);
    const displayName = (user.displayName ?? "").slice(0, 120);
    const photoURL = (user.photoURL ?? "").slice(0, 500);
    const email = (user.email ?? "").slice(0, 320);
    if (!email) return;

    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: user.uid,
        email,
        displayName,
        photoURL,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = snap.data();
      if (
        existing.displayName !== displayName ||
        existing.photoURL !== photoURL ||
        existing.email !== email
      ) {
        await updateDoc(ref, {
          email,
          displayName,
          photoURL,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadAccountData(uid: string): Promise<{
  holdings: Holding[];
  watchlist: Set<string>;
  financials: FinancialRecord[];
  statements: CompanyStatement[];
  flows: ProjectFlow[];
}> {
  const holdingsPath = `users/${uid}/holdings`;
  const watchlistPath = `users/${uid}/watchlist`;
  const financialsPath = `users/${uid}/financials`;
  const statementsPath = `users/${uid}/statements`;
  const flowsPath = `users/${uid}/flows`;

  const [holdingsSnap, watchSnap, finSnap, stmtSnap, flowsSnap] = await Promise.all([
    getDocs(query(collection(db, holdingsPath), where("ownerId", "==", uid), limit(100))).catch(
      (err) => handleFirestoreError(err, OperationType.LIST, holdingsPath)
    ),
    getDocs(query(collection(db, watchlistPath), where("ownerId", "==", uid), limit(100))).catch(
      (err) => handleFirestoreError(err, OperationType.LIST, watchlistPath)
    ),
    getDocs(query(collection(db, financialsPath), where("ownerId", "==", uid), limit(250))).catch(
      (err) => handleFirestoreError(err, OperationType.LIST, financialsPath)
    ),
    getDocs(query(collection(db, statementsPath), where("ownerId", "==", uid), limit(250))).catch(
      (err) => handleFirestoreError(err, OperationType.LIST, statementsPath)
    ),
    getDocs(query(collection(db, flowsPath), where("ownerId", "==", uid), limit(300))).catch(
      (err) => handleFirestoreError(err, OperationType.LIST, flowsPath)
    ),
  ]);

  const holdings: Holding[] = holdingsSnap.docs.map((d) => {
    const data = d.data();
    return {
      ticker: String(data.ticker),
      shares: Number(data.shares),
      cost: Number(data.cost),
      targetPrice: typeof data.targetPrice === "number" ? data.targetPrice : null,
      note: typeof data.note === "string" ? data.note : "",
    };
  });

  const watchlist = new Set<string>(watchSnap.docs.map((d) => String(d.data().ticker)));

  const financials: FinancialRecord[] = finSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      ticker: String(data.ticker),
      year: Number(data.year),
      eps: Number(data.eps),
      bvps: Number(data.bvps),
      dps: Number(data.dps),
      source: String(data.source),
    };
  });

  const statements: CompanyStatement[] = stmtSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      company: String(data.company),
      year: Number(data.year),
      business: String(data.business ?? ""),
      segments: String(data.segments ?? ""),
      recurringPct: typeof data.recurringPct === "number" ? data.recurringPct : null,
      retentionPct: typeof data.retentionPct === "number" ? data.retentionPct : null,
      revenue: Number(data.revenue),
      grossProfit: typeof data.grossProfit === "number" ? data.grossProfit : null,
      netIncome: Number(data.netIncome),
      operatingCash: Number(data.operatingCash),
      capex: Number(data.capex),
      assets: Number(data.assets),
      liabilities: Number(data.liabilities),
    };
  });

  const flows: ProjectFlow[] = flowsSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      project: String(data.project),
      day: String(data.day),
      kind: data.kind as ProjectFlow["kind"],
      amount: Number(data.amount),
      note: typeof data.note === "string" ? data.note : "",
    };
  });

  return { holdings, watchlist, financials, statements, flows };
}

export async function saveHolding(
  uid: string,
  input: { ticker: string; shares: number; cost: number; targetPrice?: number | null; note?: string }
): Promise<void> {
  const ticker = assertTicker(input.ticker);
  const path = `users/${uid}/holdings/${ticker}`;
  const ref = doc(db, "users", uid, "holdings", ticker);

  try {
    if (input.shares === 0) {
      await deleteDoc(ref);
      return;
    }
    if (!Number.isFinite(input.shares) || input.shares <= 0) {
      throw new Error("Shares must be greater than 0 (or 0 to remove).");
    }
    if (!Number.isFinite(input.cost) || input.cost < 0) {
      throw new Error("Cost per share must be 0 or greater.");
    }
    const targetPrice =
      input.targetPrice === undefined || input.targetPrice === null || !Number.isFinite(input.targetPrice)
        ? null
        : Math.max(0, input.targetPrice);
    const note = (input.note ?? "").trim().slice(0, 300);

    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        shares: input.shares,
        cost: input.cost,
        targetPrice,
        note,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ticker,
        shares: input.shares,
        cost: input.cost,
        targetPrice,
        note,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Shares")) throw error;
    if (error instanceof Error && error.message.startsWith("Cost")) throw error;
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteHolding(uid: string, ticker: string): Promise<void> {
  const clean = assertTicker(ticker);
  const path = `users/${uid}/holdings/${clean}`;
  try {
    await deleteDoc(doc(db, "users", uid, "holdings", clean));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function toggleWatchlist(uid: string, rawTicker: string, isStarred: boolean): Promise<void> {
  const ticker = assertTicker(rawTicker);
  const path = `users/${uid}/watchlist/${ticker}`;
  const ref = doc(db, "users", uid, "watchlist", ticker);
  try {
    if (isStarred) {
      await deleteDoc(ref);
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ticker,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveFinancialRecord(
  uid: string,
  input: Omit<FinancialRecord, "id">
): Promise<string> {
  const ticker = assertTicker(input.ticker);
  const year = Math.trunc(input.year);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new Error("Year must be between 2000 and 2100.");
  }
  const source = input.source.trim().slice(0, 200);
  if (source.length < 3) {
    throw new Error("Source must be at least 3 characters (report name, page).");
  }
  if (!Number.isFinite(input.eps) || !Number.isFinite(input.bvps) || !Number.isFinite(input.dps) || input.dps < 0) {
    throw new Error("Check EPS, BVPS, and DPS (dividend must be 0 or greater).");
  }

  const recordId = `${ticker}_${year}`;
  const path = `users/${uid}/financials/${recordId}`;
  const ref = doc(db, "users", uid, "financials", recordId);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        eps: input.eps,
        bvps: input.bvps,
        dps: input.dps,
        source,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ticker,
        year,
        eps: input.eps,
        bvps: input.bvps,
        dps: input.dps,
        source,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return recordId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteFinancialRecord(uid: string, recordId: string): Promise<void> {
  const path = `users/${uid}/financials/${recordId}`;
  try {
    await deleteDoc(doc(db, "users", uid, "financials", recordId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveCompanyStatement(
  uid: string,
  input: Omit<CompanyStatement, "id">
): Promise<string> {
  const company = input.company.trim().toUpperCase().slice(0, 64);
  if (!company) {
    throw new Error("Company name or ticker is required.");
  }
  const year = Math.trunc(input.year);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new Error("Year must be between 2000 and 2100.");
  }
  if (!Number.isFinite(input.revenue) || input.revenue <= 0) {
    throw new Error("Revenue must be greater than 0.");
  }
  if (!Number.isFinite(input.assets) || input.assets <= 0) {
    throw new Error("Total assets must be greater than 0.");
  }
  if (!Number.isFinite(input.capex) || input.capex < 0) {
    throw new Error("Capital spending must be 0 or greater.");
  }
  if (!Number.isFinite(input.liabilities) || input.liabilities < 0) {
    throw new Error("Total liabilities must be 0 or greater.");
  }

  const slug = sanitizeRecordId(company).slice(0, 50) || "COMPANY";
  const recordId = `${slug}_${year}`;
  const path = `users/${uid}/statements/${recordId}`;
  const ref = doc(db, "users", uid, "statements", recordId);

  const payload = {
    business: input.business.trim().slice(0, 2000),
    segments: input.segments.trim().slice(0, 1000),
    recurringPct:
      input.recurringPct !== null && Number.isFinite(input.recurringPct)
        ? Math.min(100, Math.max(0, input.recurringPct))
        : null,
    retentionPct:
      input.retentionPct !== null && Number.isFinite(input.retentionPct)
        ? Math.max(0, input.retentionPct)
        : null,
    revenue: input.revenue,
    grossProfit:
      input.grossProfit !== null && Number.isFinite(input.grossProfit) ? input.grossProfit : null,
    netIncome: input.netIncome,
    operatingCash: input.operatingCash,
    capex: input.capex,
    assets: input.assets,
    liabilities: input.liabilities,
  };

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        company,
        year,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return recordId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCompanyStatement(uid: string, recordId: string): Promise<void> {
  const path = `users/${uid}/statements/${recordId}`;
  try {
    await deleteDoc(doc(db, "users", uid, "statements", recordId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function addProjectFlow(
  uid: string,
  input: Omit<ProjectFlow, "id">
): Promise<string> {
  const project = input.project.trim().slice(0, 120);
  if (!project) throw new Error("Project name is required.");
  if (!DATE_REGEX.test(input.day)) throw new Error("Enter a valid date (YYYY-MM-DD).");
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error("Amount must be greater than 0.");
  }
  const colPath = `users/${uid}/flows`;
  try {
    const docRef = await addDoc(collection(db, colPath), {
      ownerId: uid,
      project,
      day: input.day,
      kind: input.kind,
      amount: input.amount,
      note: (input.note ?? "").trim().slice(0, 300),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, colPath);
  }
}

export async function deleteProjectFlow(uid: string, flowId: string): Promise<void> {
  const path = `users/${uid}/flows/${flowId}`;
  try {
    await deleteDoc(doc(db, "users", uid, "flows", flowId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function verifyEntitlement(user: User): Promise<void> {
  const snap = await getDocFromServer(doc(db, "investmentAccess", user.uid));
  if (auth.currentUser !== user || !snap.exists() || snap.data().email !== user.email || snap.data().enabled !== true) throw new Error("App access not configured");
}
