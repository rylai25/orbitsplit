import { test } from "node:test";
import assert from "node:assert/strict";
import { xlmToStroops, stroopsToXlm, splitStroops, validateRecipients } from "../src/split.js";

const A = "G" + "A".repeat(55);
const B = "G" + "B".repeat(55);
const C = "G" + "C".repeat(55);

test("xlm <-> stroops round-trips", () => {
  assert.equal(xlmToStroops("100"), 1_000_000_000n);
  assert.equal(xlmToStroops("0.0000001"), 1n);
  assert.equal(stroopsToXlm(1_500_000_000n), "150");
  assert.equal(stroopsToXlm(1n), "0.0000001");
  assert.throws(() => xlmToStroops("1.00000001"), /Invalid/);
  assert.throws(() => xlmToStroops("-5"), /Invalid/);
});

test("50/30/20 split of 100 XLM is exact", () => {
  const parts = splitStroops(xlmToStroops("100"), [
    { address: A, percent: 50 },
    { address: B, percent: 30 },
    { address: C, percent: 20 },
  ]);
  assert.deepEqual(parts.map((p) => p.amount), ["50", "30", "20"]);
});

test("awkward split loses no stroop (largest remainder)", () => {
  const total = xlmToStroops("10.0000003");
  const parts = splitStroops(total, [
    { address: A, percent: 33.33 },
    { address: B, percent: 33.33 },
    { address: C, percent: 33.34 },
  ]);
  assert.equal(parts.reduce((a, p) => a + p.stroops, 0n), total);
});

test("rejects percents that do not total 100", () => {
  assert.throws(
    () => splitStroops(xlmToStroops("100"), [{ address: A, percent: 50 }, { address: B, percent: 40 }]),
    /total 100/
  );
});

test("rejects duplicates, bad addresses, empty list", () => {
  assert.throws(() => validateRecipients([]), /At least one/);
  assert.throws(() => validateRecipients([{ address: "nope", percent: 100 }]), /Invalid Stellar/);
  assert.throws(
    () => validateRecipients([{ address: A, percent: 50 }, { address: A, percent: 50 }]),
    /Duplicate/
  );
});

test("rejects shares below the 1 XLM new-account reserve", () => {
  assert.throws(
    () => splitStroops(xlmToStroops("1.5"), [{ address: A, percent: 50 }, { address: B, percent: 50 }]),
    /minimum is 1 XLM/
  );
});

import { muxedDepositAddress, parseMuxedDepositAddress, TEMPLATES, StellarSdk } from "../src/stellar.js";
test("muxed deposit address round-trips team id", () => {
  const base = StellarSdk.Keypair.random().publicKey();
  const muxed = muxedDepositAddress(base, 7);
  assert.ok(muxed.startsWith("M"));
  const parsed = parseMuxedDepositAddress(muxed);
  assert.equal(parsed.baseAccount, base);
  assert.equal(parsed.teamId, "7");
});
test("creator-team template totals 100", () => {
  assert.equal(TEMPLATES["creator-team"].reduce((a, t) => a + t.percent, 0), 100);
});
