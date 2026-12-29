/** Writes docs/evidence/README.md from the recorded runs, so the table cannot drift from them. */
import { readFileSync, writeFileSync } from "node:fs";
import type { Evidence } from "./run";

const file = (name: string) => new URL(`../../docs/evidence/${name}`, import.meta.url);
const EXPLORER = "https://stellar.expert/explorer/testnet";
const BASE_EXPLORER = "https://sepolia.basescan.org";

export function writeReport(): void {
  const { settlementContract, evidence } = JSON.parse(
    readFileSync(file("testnet.json"), "utf8"),
  ) as { settlementContract: string; evidence: Evidence[] };
  const rows = evidence.map(({ claim, passed, ranAt, transactions, origin, remote }) => {
    const links = [
      ...(origin
        ? [
            `[\`${origin.hash.slice(0, 10)}\` on ${origin.chain}](${BASE_EXPLORER}/tx/${origin.hash})`,
          ]
        : []),
      ...transactions.map(({ hash }) => `[\`${hash.slice(0, 8)}\`](${EXPLORER}/tx/${hash})`),
      ...(remote
        ? [
            `[\`${remote.hash.slice(0, 10)}\` on ${remote.chain}](${BASE_EXPLORER}/tx/${remote.hash})`,
          ]
        : []),
    ];
    const proof = links.join(", ") || "Refused before the ledger";
    return `| ${claim} | ${passed ? "Yes" : "**No**"} | ${proof} | ${ranAt.slice(0, 16).replace("T", " ")} |`;
  });
  writeFileSync(
    file("README.md"),
    `# Testnet evidence

Every row is a real run on Stellar testnet, recorded by \`pnpm evidence\` in
[testnet.json](testnet.json) with balances before and after. \`pnpm evidence:verify\` then checks each
transaction against the public ledger, and Base's where the merchant is paid there, using plain
HTTP and none of Totalis's own code.

| What was shown | Passed | Transaction | Run at (UTC) |
| --- | --- | --- | --- |
${rows.join("\n")}

The failed payments are meant to fail. They are on the ledger as failed transactions with no effects:
only the sponsor's network fee was used.

Settlement contract: [\`${settlementContract}\`](${EXPLORER}/contract/${settlementContract})

Testnet is reset from time to time. After a reset these links stop working, and
\`pnpm testnet:setup && pnpm testnet:deploy && pnpm evidence\` records a fresh set.
`,
  );
}

if (process.argv[1]?.endsWith("report.ts")) writeReport();
