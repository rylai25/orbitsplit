#!/usr/bin/env node
// Zero-dependency web demo: serves public/index.html and a small JSON API.
// POST /api/demo  -> runs the full testnet split with fresh accounts
// POST /api/plan  -> { totalXlm, recipients:[{address,label,percent}] }
//                    returns the exact share plan without sending anything
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { StellarSdk, fundTestnetAccount, submitSplit, serverFor, xlmBalance, muxedDepositAddress, TEMPLATES } from "./stellar.js";
import { splitStroops, xlmToStroops } from "./split.js";

const here = dirname(fileURLToPath(import.meta.url));
const port = process.env.PORT || 4173;

function json(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  let data = "";
  for await (const chunk of req) {
    data += chunk;
    if (data.length > 64_000) throw new Error("Body too large");
  }
  return data ? JSON.parse(data) : {};
}

const server = createServer(async (req, res) => {
  try {
    if (req.method === "GET" && (req.url === "/" || req.url === "/index.html")) {
      const html = await readFile(join(here, "..", "public", "index.html"), "utf8");
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(html);
    }
    if (req.method === "POST" && req.url === "/api/plan") {
      const { totalXlm, recipients } = await readBody(req);
      const parts = splitStroops(xlmToStroops(totalXlm), recipients);
      return json(res, 200, {
        parts: parts.map(({ address, label, percent, amount }) => ({ address, label, percent, amount })),
      });
    }
    if (req.method === "POST" && req.url === "/api/demo") {
      const sender = StellarSdk.Keypair.random();
      const team = TEMPLATES["creator-team"].map((t) => ({
        ...t,
        keypair: StellarSdk.Keypair.random(),
        mode: t.label === "Manager" ? "claim" : undefined,
      }));
      await fundTestnetAccount(sender.publicKey());
      const receipt = await submitSplit({
        sourceSecret: sender.secret(),
        totalXlm: "100",
        memo: "OrbitSplit demo",
        recipients: team.map((t) => ({ address: t.keypair.publicKey(), label: t.label, percent: t.percent, mode: t.mode })),
      });
      const horizon = serverFor("testnet");
      for (const [i, part] of receipt.parts.entries()) {
        part.mode = team[i].mode ?? "account";
        part.balance = part.mode === "claim" ? part.amount + " (claimable)" : await xlmBalance(horizon, part.address);
      }
      return json(res, 200, { sender: sender.publicKey(), depositAddress: muxedDepositAddress(sender.publicKey(), 7), ...receipt });
    }
    json(res, 404, { error: "Not found" });
  } catch (e) {
    json(res, 400, { error: e.message });
  }
});

server.listen(port, () => console.log(`OrbitSplit demo at http://localhost:${port}`));
