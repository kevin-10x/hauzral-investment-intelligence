import {test} from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { authMiddleware, providerGate, verifyFirebase, PROJECT } from "../server-auth.ts";
const good = {uid:"alice",sub:"alice",aud:PROJECT,iss:"https://securetoken.google.com/"+PROJECT,exp:Date.now()/1000+3600,email:"alice@example.test",email_verified:true,firebase:{sign_in_provider:"google.com"}};
test("bearer verification and provider protection", async ()=>{
 const app=express(); let called=0, now=86400000;
 const verify=async t=>{
   if(t==="invalid")throw Error();
   return {...good,...({
     wrongaud:{aud:"bad"}, wrongiss:{iss:"bad"}, expired:{exp:0}, unverified:{email_verified:false},
     wrongprovider:{firebase:{sign_in_provider:"password"}}, stranger:{email:"bob@example.test"}, sub:{sub:"bob"}
   })[t]};
 };
 app.use("/api",authMiddleware(verify,new Set(["alice@example.test"])));
 app.get("/api/session",(req,res)=>res.json({uid:res.locals.uid}));
 app.post("/api/provider",providerGate("TEST_PROVIDER_ENABLED",2,()=>now),express.json(),(req,res)=>{called++;res.json({ok:true})});
 const server=app.listen(0,"127.0.0.1"); await new Promise(r=>server.on("listening",r));
 const base="http://127.0.0.1:"+server.address().port;
 const get=t=>fetch(base+"/api/session",{headers:t?{authorization:"Bearer "+t}:{}});
 const post=t=>fetch(base+"/api/provider",{method:"POST",headers:t?{authorization:"Bearer "+t}:{}});
 try {
 assert.equal((await get()).status,401);
 assert.equal((await get("invalid")).status,401);
 for(const t of ["wrongaud","wrongiss","expired","unverified","wrongprovider","stranger","sub"]) assert.equal((await get(t)).status,403);
 assert.deepEqual(await (await get("good")).json(),{uid:"alice"});
 delete process.env.TEST_PROVIDER_ENABLED;
 assert.equal((await post("good")).status,503);
 assert.equal(called,0);
 process.env.TEST_PROVIDER_ENABLED="1";
 assert.equal((await post()).status,401);
 assert.equal((await post("good")).status,200);
 assert.equal((await post("good")).status,429);
 now+=60000;
 assert.equal((await post("good")).status,200);
 now+=60000;
 assert.equal((await post("good")).status,429);
 assert.equal(called,2);
 } finally {delete process.env.TEST_PROVIDER_ENABLED;server.close();}
});
test("production verifier rejects invalid tokens without reaching providers",async()=>{await assert.rejects(verifyFirebase("not-a-token"));});
test("production verifier refuses emulator tokens",async()=>{
 process.env.FIREBASE_AUTH_EMULATOR_HOST="127.0.0.1:9099";
 try{await assert.rejects(verifyFirebase("not-a-token"));}finally{delete process.env.FIREBASE_AUTH_EMULATOR_HOST}
});
import {sessionGuard} from "../src/lib/sessionGuard.ts";
test("stale identity completions cannot publish after account switch or logout", async ()=>{
 const guard=sessionGuard();
 const old=guard.begin();
 const next=guard.begin();
 assert.equal(guard.current(old),false);
 assert.equal(guard.current(next),true);
 const logout=guard.begin();
 assert.equal(guard.current(next),false);
 assert.equal(guard.current(logout),true);
 guard.close();
 assert.equal(guard.current(logout),false);
});
