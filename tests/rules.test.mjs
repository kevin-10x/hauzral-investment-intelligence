import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { doc, collection, query, where, getDocs, getDoc, setDoc, updateDoc, serverTimestamp, Timestamp } from "firebase/firestore";
const base = Boolean(process.env.BASELINE_RULES);
const rules = fs.readFileSync(process.env.BASELINE_RULES || "firestore.rules", "utf8");
const projectId = "demo-hauzral-rules";
const email = id => id + "@example.test";
const token = (id, verified=true, provider="google.com") => ({email:email(id),email_verified:verified,firebase:{sign_in_provider:provider}});
const row = (ownerId="alice") => ({ownerId,ticker:"SCOM",shares:10,cost:20,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
const flow = () => ({ownerId:"alice",project:"Demo",day:"2026-01-01",kind:"investment",amount:100,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
test("Firestore owner boundaries and Dirty Dozen cases on disposable emulator", async () => {
 const env = await initializeTestEnvironment({projectId,firestore:{host:"127.0.0.1",port:8087,rules}});
 try {
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async c => {
   for(const id of ["alice","bob"]) await setDoc(doc(c.firestore(),"investmentAccess",id),{enabled:true,email:email(id)});
 });
 const a=env.authenticatedContext("alice",token("alice")).firestore();
 const b=env.authenticatedContext("bob",token("bob")).firestore();
 const u=env.authenticatedContext("alice",token("alice",false)).firestore();
 const guest=env.unauthenticatedContext().firestore();
 const hold=db=>doc(db,"users/alice/holdings/SCOM");
 await assertFails(getDoc(hold(guest)));
 await assertFails(setDoc(hold(u),row()));
 await assertFails(getDoc(doc(b,"users/alice/profile/info")));
 await assertFails(setDoc(hold(b),row("bob")));
 await assertFails(setDoc(hold(a),row("bob")));
 await assertFails(setDoc(hold(a),{...row(),isAdmin:true}));
 await assertFails(setDoc(doc(a,"users/alice/flows/f1"),{...flow(),createdAt:Timestamp.fromMillis(0)}));
 await assertSucceeds(setDoc(hold(a),row()));
 await assertSucceeds(getDoc(hold(a)));
 await assertSucceeds(getDocs(query(collection(a,"users/alice/holdings"),where("ownerId","==","alice"))));
 await assertFails(updateDoc(hold(a),{createdAt:Timestamp.fromMillis(0),updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(hold(a),{ownerId:"bob",updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(hold(a),{shares:-50,updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(hold(a),{note:"x".repeat(301),updatedAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(hold(a),{shares:11,updatedAt:serverTimestamp()}));
 await assertFails(setDoc(doc(a,"users/alice/flows/f2"),{...flow(),kind:"delete_all"}));
 await assertFails(setDoc(doc(a,"users/alice/financials/"+"a".repeat(200)),{ownerId:"alice",ticker:"SCOM",year:2025,eps:1,bvps:2,dps:1,source:"fixture",createdAt:serverTimestamp(),updatedAt:serverTimestamp()}));
 await assertFails(getDocs(query(collection(b,"users/alice/statements"),where("ownerId","==","alice"))));
 await assertFails(getDoc(hold(b)));
 const unauthorized=env.authenticatedContext("mallory",token("mallory")).firestore();
 const otherProvider=env.authenticatedContext("alice",token("alice",true,"password")).firestore();
 if (base) {
   await assertSucceeds(setDoc(doc(unauthorized,"users/mallory/holdings/SCOM"),row("mallory")));
   await assertSucceeds(getDoc(hold(otherProvider)));
 } else {
   await assertFails(setDoc(doc(unauthorized,"users/mallory/holdings/SCOM"),row("mallory")));
   await assertFails(getDoc(hold(otherProvider)));
   await assertSucceeds(getDoc(doc(a,"investmentAccess/alice")));
   await assertFails(getDoc(doc(b,"investmentAccess/alice")));
   await assertFails(setDoc(doc(unauthorized,"investmentAccess/mallory"),{enabled:true,email:email("mallory")}));
   await assertFails(updateDoc(doc(a,"investmentAccess/alice"),{enabled:false}));
   await env.withSecurityRulesDisabled(async c => await updateDoc(doc(c.firestore(),"investmentAccess/alice"),{enabled:false}));
   await assertFails(getDoc(hold(a)));
 }
 } finally {await env.cleanup();}
});
