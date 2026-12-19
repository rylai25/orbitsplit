# OrbitSplit 🛰️

**The payout router for creator teams.** A brand pays one deposit address;
OrbitSplit fans the money out to creator, editor, manager and tax reserve by
template — atomically, in a single Stellar transaction.

Built for **Stellar Hacks: Full Orbit** (DoraHacks, Dec 2026).

## Who it is for

Indonesian creator teams (and any small team) who get paid as a group —
brand deals, AdSense, streaming revenue — then split the money by hand from
a spreadsheet, one transfer at a time, with rounding arguments included.
OrbitSplit replaces that with one address, one template, one transaction,
one receipt everyone can verify.

## How it works

1. **One deposit address per team, no new account per team.** A muxed
   address (`M...`) wraps the router's base account plus a 64-bit team id,
   so a brand pays "the team's address" and the router knows which split
   template the money belongs to. (Muxed addresses are one of the 2026
   mixtape prompts in the Full Orbit ideas list.)
2. **Template split, exact to the stroop.** Shares are computed in stroops
   with a largest-remainder method, so parts always sum to the exact total.
   Built-in templates: `creator-team` (50/30/10/10 incl. tax reserve),
   `duo` (70/30), `arisan` (equal quarters).
3. **One atomic transaction.** Stellar allows up to 100 operations per
   transaction, so up to 90 recipients are paid all-or-nothing: one fee,
   one tx hash as the receipt.
4. **Recipients without a wallet still get paid.** New accounts are created
   by their share; recipients flagged `mode: "claim"` receive a claimable
   balance they can claim later — no account, trustline or XLM needed on
   their side to receive.
5. **Preflight + bookkeeping.** Balance is checked before signing so a
   split never half-fails, and every split produces a CSV receipt.

## How to run

Requires Node.js ≥ 20. No secrets, no `.env`.

```bash
npm install
npm run demo   # full live split on Stellar testnet, balances verified
npm start      # web demo at http://localhost:4173
npm test       # unit tests (split math, validation, muxed addresses)
```

`npm run demo` creates fresh testnet accounts, funds the router via
Friendbot, splits 100 XLM by the creator-team template in one transaction,
verifies every balance (including the manager's claimable balance), and
writes `receipt.csv`.

## Proof it runs (Stellar testnet)

- Split transaction: `6cf68001b2d3d041a402464dfdb1c627ee2a4766f0f85415692148c98d080161`
  — https://stellar.expert/explorer/testnet/tx/6cf68001b2d3d041a402464dfdb1c627ee2a4766f0f85415692148c98d080161
  (ledger 6327322; Creator 50 / Editor 30 / Manager 10 claimable /
  Tax reserve 10 XLM, all verified after submit)
- Earlier 3-way split: `7b0db3e583a98012d4b0c5670af61fc662e759894265c6371b40b2c02a84d5bf`

## API

- `POST /api/plan` — `{ totalXlm, recipients: [{address, label, percent}] }`
  → exact share plan, sends nothing.
- `POST /api/demo` — runs the full testnet split, returns tx hash, muxed
  deposit address and verified balances.

## Honest status

Working: muxed deposit addresses, template splits, atomic multi-recipient
transaction, create-account + claimable-balance fallbacks, preflight check,
CSV receipt, web + CLI demo, 8 unit tests. All on testnet with native XLM.

Not yet: automatic fan-out triggered by an incoming deposit (the demo
triggers the split explicitly), stablecoin assets (USDC/EURC), mainnet
wallet signing (Freighter/Varial), claim-link UI, IDR estimate. The
rupiah off-ramp leg still happens at an exchange — OrbitSplit does not
claim to solve that.

## License

MIT
