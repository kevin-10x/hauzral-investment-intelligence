import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import { setTimeout } from "node:timers/promises";

const password = "local-fixture-not-a-real-secret-723b";
const credentials = "Basic " + Buffer.from("preview:"+password).toString("base64");

async function allocatePort() {
  const s = net.createServer();
  await new Promise((resolve, reject) => {
    s.once("error", reject);
    s.listen(0, "127.0.0.1", resolve);
  });
  const port = s.address().port;
  await new Promise(resolve => s.close(resolve));
  return port;
}

async function start(passwordValue) {
  const port = await allocatePort();
  const child = spawn(process.execPath, ["render-preview.mjs"], {
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      PATH: process.env.PATH,
      NODE_ENV: "production",
      PREVIEW_TEST_LOCAL: "1",
      PORT: String(port),
      APP_PASSWORD: passwordValue,
    }
  });
  const origin = `http://127.0.0.1:${port}`;
  try {
    for (let i = 0; i < 60; ++i) {
      if (child.exitCode != null) throw new Error("Preview stopped unexpectedly.");
      try {
        await fetch(origin + "/health");
        return {child, origin};
      } catch {}
      await setTimeout(100);
    }
    throw new Error("Preview did not start.");
  } catch (error) {
    child.kill();
    throw error;
  }
}

test("offline preview bundle contains no Firebase config or live provider endpoints", () => {
  assert.equal(fs.readFileSync("dist/render-preview.marker", "utf8"), "offline-read-only-v1");
  const config=JSON.parse(fs.readFileSync("firebase-applet-config.json","utf8"));
  const html=fs.readFileSync("dist/index.html","utf8");
  const js=fs.readdirSync("dist/assets").filter(p=>p.endsWith(".js"))
    .map(p=>fs.readFileSync("dist/assets/"+p,"utf8")).join("\n");
  for (const token of [config.apiKey, config.projectId, config.authDomain,
    "identitytoolkit.googleapis.com","firestore.googleapis.com",
    "oauth2.googleapis.com","api.oanor.com","generativelanguage.googleapis.com"]) {
    if (typeof token === "string" && token.length > 7) assert.equal(js.includes(token),false,"Unexpected live configuration in bundle");
  }
  assert.equal(html.includes("fonts.googleapis.com"),false);
  assert.equal(html.includes("fonts.gstatic.com"),false);
  assert.ok(js.includes("Protected, read-only sample-data preview."));
});

test("missing or insufficient owner password fails closed", async () => {
  const { child, origin } = await start("");
  try {
    const health = await fetch(origin + "/health");
    assert.equal(health.status,503);
    assert.equal((await health.json()).status,"configuration-required");
    assert.equal((await fetch(origin + "/")).status,503);
    assert.equal((await fetch(origin + "/api/market")).status,503);
  } finally { child.kill(); }
});

test("protected homepage, static assets, sample market, and disabled integrations", async () => {
  const { child, origin } = await start(password);
  const request=(p,opts={})=>fetch(origin+p,opts);
  const auth={headers:{Authorization:credentials}};
  try {
    const health=await request("/health");
    assert.equal(health.status,200);
    assert.equal((await health.json()).mode,"protected-sample-preview");
    const asset=fs.readdirSync("dist/assets").find(p=>p.endsWith(".js"));
    for (const p of ["/","/deep","/assets/"+asset,"/api/market","/api/history/SCOM","/api/ai/research"]) {
      assert.equal((await request(p)).status,401);
      assert.equal((await request(p,{headers:{Authorization:"Basic garbage"}})).status,401);
    }
    const home=await request("/",auth);
    assert.equal(home.status,200);
    assert.ok((await home.text()).includes("Hauzral Invest"));
    assert.match(home.headers.get("content-security-policy"),/connect-src 'self'/);
    assert.equal(home.headers.get("x-frame-options"),"DENY");
    assert.equal(home.headers.get("cache-control"),"private, no-store");
    assert.equal((await request("/deep",auth)).status,200);
    assert.equal((await request("/assets/"+asset,auth)).status,200);
    const market=await request("/api/market",auth);
    const data=await market.json();
    assert.equal(market.status,200);
    assert.equal(data.sample_data,true);
    assert.equal(data.fetched_at,null);
    assert.equal(data.quotes.length,16);
    assert.equal(data.quotes[0].price,20);
    assert.deepEqual(await (await request("/api/history/SCOM",auth)).json(),[]);
    for (const p of ["/api/ai/research","/api/ai/extract-financials","/api/holdings","/api/portfolio","/api/research","/api/projects"]) {
      assert.equal((await request(p,auth)).status,403);
      for (const method of ["POST","PUT","DELETE"]) {
        assert.equal((await request(p,{method,headers:auth.headers})).status,405);
      }
    }
    assert.equal((await request("/firebase-applet-config.json",auth)).status,404);
    assert.equal((await request("/server.ts",auth)).status,404);
    assert.equal((await request("/.env",auth)).status,404);
  } finally { child.kill(); }
});
