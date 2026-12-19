import * as StellarSdk from "@stellar/stellar-sdk";
import { splitStroops, xlmToStroops } from "./split.js";

export const NETWORKS = {
  testnet: {
    horizon: "https://horizon-testnet.stellar.org",
    passphrase: StellarSdk.Networks.TESTNET,
    friendbot: "https://friendbot.stellar.org",
    explorer: "https://stellar.expert/explorer/testnet",
  },
  public: {
    horizon: "https://horizon.stellar.org",
    passphrase: StellarSdk.Networks.PUBLIC,
    friendbot: null,
    explorer: "https://stellar.expert/explorer/public",
  },
};

/**
 * One deposit address per creator team, without a new account per team.
 * A muxed address (M...) wraps a base account plus a 64-bit team id, so a
 * brand can pay "the team's address" and the router knows which split
 * template the money belongs to. This is the 2026 mixtape trick the
 * Full Orbit ideas list explicitly asks for.
 */
export function muxedDepositAddress(basePublicKey, teamId) {
  const account = new StellarSdk.Account(basePublicKey, "0");
  return new StellarSdk.MuxedAccount(account, String(teamId)).accountId();
}

export function parseMuxedDepositAddress(muxedAddress) {
  const muxed = StellarSdk.MuxedAccount.fromAddress(muxedAddress, "0");
  return { baseAccount: muxed.baseAccount().accountId(), teamId: muxed.id() };
}

/** Ready-made split templates for Indonesian creator teams. */
export const TEMPLATES = {
  "creator-team": [
    { label: "Creator", percent: 50 },
    { label: "Editor", percent: 30 },
    { label: "Manager", percent: 10 },
    { label: "Tax reserve", percent: 10 },
  ],
  "duo": [
    { label: "Creator", percent: 70 },
    { label: "Editor", percent: 30 },
  ],
  "arisan": [
    { label: "Member 1", percent: 25 },
    { label: "Member 2", percent: 25 },
    { label: "Member 3", percent: 25 },
    { label: "Member 4", percent: 25 },
  ],
};

export function serverFor(network = "testnet") {
  return new StellarSdk.Horizon.Server(NETWORKS[network].horizon);
}

/** Fund a fresh testnet account via Friendbot (testnet only). */
export async function fundTestnetAccount(publicKey) {
  const res = await fetch(`${NETWORKS.testnet.friendbot}?addr=${encodeURIComponent(publicKey)}`);
  if (!res.ok) throw new Error(`Friendbot failed (${res.status}) for ${publicKey}`);
  return res.json();
}

export async function accountExists(server, publicKey) {
  try {
    await server.loadAccount(publicKey);
    return true;
  } catch (e) {
    if (e?.response?.status === 404) return false;
    throw e;
  }
}

export async function xlmBalance(server, publicKey) {
  const acct = await server.loadAccount(publicKey);
  return acct.balances.find((b) => b.asset_type === "native")?.balance ?? "0";
}

/**
 * Build (but do not sign) one transaction that pays every recipient.
 * Existing accounts get a payment op; brand-new accounts get a
 * createAccount op with their share as starting balance — so a split can
 * onboard people who have never held XLM, still in a single transaction.
 */
export async function buildSplitTransaction({ network = "testnet", sourcePublicKey, totalXlm, recipients, memo }) {
  const server = serverFor(network);
  const parts = splitStroops(xlmToStroops(totalXlm), recipients);
  const source = await server.loadAccount(sourcePublicKey);
  const builder = new StellarSdk.TransactionBuilder(source, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: NETWORKS[network].passphrase,
  });
  for (const p of parts) {
    if (p.mode === "claim") {
      // Recipient has no wallet yet: park their share as a claimable
      // balance they can claim later from a link — no account, no
      // trustline, no XLM needed on their side to receive.
      builder.addOperation(
        StellarSdk.Operation.createClaimableBalance({
          asset: StellarSdk.Asset.native(),
          amount: p.amount,
          claimants: [
            new StellarSdk.Claimant(p.address, StellarSdk.Claimant.predicateUnconditional()),
          ],
        })
      );
    } else if (await accountExists(server, p.address)) {
      builder.addOperation(
        StellarSdk.Operation.payment({
          destination: p.address,
          asset: StellarSdk.Asset.native(),
          amount: p.amount,
        })
      );
    } else {
      builder.addOperation(
        StellarSdk.Operation.createAccount({
          destination: p.address,
          startingBalance: p.amount,
        })
      );
    }
  }
  if (memo) builder.addMemo(StellarSdk.Memo.text(String(memo).slice(0, 28)));
  builder.setTimeout(180);
  return { transaction: builder.build(), parts };
}

/** CSV receipt a team can paste into their bookkeeping. */
export function receiptCsv(receipt) {
  const rows = [["label", "address", "percent", "amount_xlm", "tx_hash"]];
  for (const p of receipt.parts)
    rows.push([p.label ?? "", p.address, p.percent, p.amount, receipt.hash]);
  return rows.map((r) => r.join(",")).join("\n") + "\n";
}

/** Sign with a secret key (demo/testnet) and submit. Returns receipt data. */
export async function submitSplit({ network = "testnet", sourceSecret, totalXlm, recipients, memo }) {
  const keypair = StellarSdk.Keypair.fromSecret(sourceSecret);
  // Preflight: fail before signing if the sender cannot cover total + fees,
  // so a split never half-fails in front of the whole team.
  const server0 = serverFor(network);
  const balance = Number(await xlmBalance(server0, keypair.publicKey()));
  const needed = Number(totalXlm) + recipients.length * 0.00001 + 1; // fees + base reserve
  if (balance < needed)
    throw new Error(`Insufficient balance: have ${balance} XLM, need ~${needed.toFixed(5)} XLM`);
  const { transaction, parts } = await buildSplitTransaction({
    network,
    sourcePublicKey: keypair.publicKey(),
    totalXlm,
    recipients,
    memo,
  });
  transaction.sign(keypair);
  const server = serverFor(network);
  const result = await server.submitTransaction(transaction);
  return {
    hash: result.hash,
    ledger: result.ledger,
    explorerUrl: `${NETWORKS[network].explorer}/tx/${result.hash}`,
    parts: parts.map(({ address, label, percent, amount }) => ({ address, label, percent, amount })),
  };
}

export { StellarSdk };
