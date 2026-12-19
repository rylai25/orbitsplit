// Pure split math. All money is handled in stroops (1 XLM = 10^7 stroops)
// with BigInt, so shares always add up to the exact total — no rounding dust
// is created or lost, which is the whole point of a revenue split.

export const STROOPS_PER_XLM = 10_000_000n;
export const MAX_RECIPIENTS = 90; // Stellar caps a transaction at 100 operations
export const MIN_SHARE_STROOPS = 10_000_000n; // 1 XLM: base reserve for a new account

export function xlmToStroops(xlm) {
  const s = String(xlm).trim();
  if (!/^\d+(\.\d{1,7})?$/.test(s)) throw new Error(`Invalid XLM amount: ${xlm}`);
  const [whole, frac = ""] = s.split(".");
  return BigInt(whole) * STROOPS_PER_XLM + BigInt(frac.padEnd(7, "0"));
}

export function stroopsToXlm(stroops) {
  const neg = stroops < 0n;
  const abs = neg ? -stroops : stroops;
  const whole = abs / STROOPS_PER_XLM;
  const frac = String(abs % STROOPS_PER_XLM).padStart(7, "0").replace(/0+$/, "");
  return (neg ? "-" : "") + whole.toString() + (frac ? `.${frac}` : "");
}

/**
 * Validate a recipient list: [{ address, label?, percent }]
 * Percents may be fractional (e.g. 33.33) but must total exactly 100
 * within 0.01, addresses must look like Stellar public keys, no duplicates.
 */
export function validateRecipients(recipients) {
  if (!Array.isArray(recipients) || recipients.length === 0)
    throw new Error("At least one recipient is required");
  if (recipients.length > MAX_RECIPIENTS)
    throw new Error(`Too many recipients: max ${MAX_RECIPIENTS} per transaction`);
  const seen = new Set();
  let total = 0;
  for (const r of recipients) {
    if (!/^G[A-Z2-7]{55}$/.test(r.address ?? ""))
      throw new Error(`Invalid Stellar address: ${r.address}`);
    if (seen.has(r.address)) throw new Error(`Duplicate recipient: ${r.address}`);
    seen.add(r.address);
    if (!(r.percent > 0) || r.percent > 100)
      throw new Error(`Invalid percent for ${r.address}: ${r.percent}`);
    total += r.percent;
  }
  if (Math.abs(total - 100) > 0.01)
    throw new Error(`Percents must total 100, got ${total.toFixed(2)}`);
  return recipients;
}

/**
 * Split `totalStroops` by percent. Largest-remainder method: everyone gets
 * floor(share), leftover stroops go one each to the largest fractional
 * remainders, so sum(parts) === totalStroops exactly.
 */
export function splitStroops(totalStroops, recipients) {
  validateRecipients(recipients);
  if (totalStroops <= 0n) throw new Error("Total must be positive");
  const parts = recipients.map((r, i) => {
    // percent with 2 decimals -> basis points of a percent (10000 = 100%)
    const bp = BigInt(Math.round(r.percent * 100));
    const exact = totalStroops * bp; // scaled by 10000
    return { ...r, index: i, stroops: exact / 10000n, remainder: exact % 10000n };
  });
  let assigned = parts.reduce((a, p) => a + p.stroops, 0n);
  const order = [...parts].sort((a, b) =>
    a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1
  );
  for (const p of order) {
    if (assigned >= totalStroops) break;
    p.stroops += 1n;
    assigned += 1n;
  }
  for (const p of parts) {
    if (p.stroops < MIN_SHARE_STROOPS)
      throw new Error(
        `Share for ${p.label ?? p.address} is ${stroopsToXlm(p.stroops)} XLM; ` +
          `minimum is 1 XLM (new-account base reserve). Increase the total or drop a recipient.`
      );
    p.amount = stroopsToXlm(p.stroops);
  }
  return parts;
}
