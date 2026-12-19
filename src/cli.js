#!/usr/bin/env node
// OrbitSplit demo: one command, real Stellar testnet transaction.
// A brand pays the creator team's muxed deposit address; the router splits
// 100 XLM by the creator-team template (50/30/10/10) in ONE transaction.
// The manager has no wallet yet, so their share lands as a claimable
// balance they can claim later. Every balance is verified, receipt.csv
// is written for bookkeeping.
import { writeFileSync } from "node:fs";
import {
  StellarSdk, fundTestnetAccount, submitSplit, serverFor, xlmBalance,
  muxedDepositAddress, parseMuxedDepositAddress, receiptCsv, TEMPLATES,
} from "./stellar.js";

const router = StellarSdk.Keypair.random();
const template = TEMPLATES["creator-team"];
const team = template.map((t) => ({
  ...t,
  keypair: StellarSdk.Keypair.random(),
  // Manager has no wallet yet -> claimable balance fallback.
  mode: t.label === "Manager" ? "claim" : undefined,
}));

const depositAddress = muxedDepositAddress(router.publicKey(), 7);
console.log("OrbitSplit demo — Stellar testnet");
console.log(`Team deposit address (muxed, team #7): ${depositAddress}`);
console.log(`  -> routes to base ${parseMuxedDepositAddress(depositAddress).baseAccount}`);
console.log("Funding router via Friendbot…");
await fundTestnetAccount(router.publicKey());

console.log("Splitting 100 XLM by creator-team template in ONE transaction…");
const receipt = await submitSplit({
  sourceSecret: router.secret(),
  totalXlm: "100",
  memo: "Brand deal payout",
  recipients: team.map((t) => ({
    address: t.keypair.publicKey(), label: t.label, percent: t.percent, mode: t.mode,
  })),
});

console.log(`\nTransaction: ${receipt.hash}`);
console.log(`Ledger:      ${receipt.ledger}`);
console.log(`Explorer:    ${receipt.explorerUrl}\n`);

const server = serverFor("testnet");
let ok = true;
for (const [i, part] of receipt.parts.entries()) {
  if (team[i].mode === "claim") {
    const { records } = await server.claimableBalances().claimant(part.address).call();
    const found = records.some((r) => Number(r.amount) === Number(part.amount));
    ok &&= found;
    console.log(`${part.label.padEnd(14)} ${part.address}  claimable ${part.amount} XLM ${found ? "✓ (claim later, no wallet needed)" : "✗ not found"}`);
  } else {
    const balance = await xlmBalance(server, part.address);
    const match = Number(balance) === Number(part.amount);
    ok &&= match;
    console.log(`${part.label.padEnd(14)} ${part.address}  balance ${balance} XLM ${match ? "✓" : "✗ expected " + part.amount}`);
  }
}
writeFileSync(new URL("../receipt.csv", import.meta.url), receiptCsv(receipt));
console.log("\nReceipt written to receipt.csv");
console.log(ok ? "✓ All shares landed exactly. One transaction, whole team paid." : "✗ Mismatch!");
process.exit(ok ? 0 : 1);
