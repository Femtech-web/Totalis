/**
 * Proves the published package works for a stranger: packs it, installs the tarball with npm in a
 * new folder outside this repository, and uses it there the way the README says to.
 *
 *   pnpm sdk:check                       packs the working copy
 *   pnpm sdk:check @usetotalis/checkout     tests what is on npm now
 */
import { execFile, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { Evidence } from "../evidence/run";

const root = fileURLToPath(new URL("../..", import.meta.url));
const consumer = mkdtempSync(join(tmpdir(), "totalis-consumer-"));
const run = (command: string, args: string[], cwd = consumer) =>
  execFileSync(command, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const step = (label: string, work: () => string | void) => {
  try {
    const note = work();
    console.log(`OK    ${label}${note ? `: ${note}` : ""}`);
  } catch (error) {
    const { stdout, stderr, message } = error as { stdout?: string; stderr?: string } & Error;
    console.error(`FAIL  ${label}\n${stdout ?? ""}${stderr ?? message}`);
    process.exit(1);
  }
};

const published = process.argv[2];
let target = published ?? "";
if (!published) {
  step("packs", () => {
    run("pnpm", ["--filter", "@usetotalis/checkout", "build"], root);
    const packed = run(
      "pnpm",
      ["pack", "--pack-destination", consumer],
      `${root}packages/checkout`,
    );
    target = packed.trim().split("\n").at(-1)!;
    const files = run("tar", ["-tzf", target]).trim().split("\n");
    const allowed = /^package\/(dist\/[\w.-]+|package\.json|README\.md|LICENSE)$/;
    const extra = files.filter((file) => !allowed.test(file));
    if (extra.length) throw new Error(`Unexpected files: ${extra.join(", ")}`);
    const text = run("tar", ["-xzOf", target]);
    if (/workspace:|@totalis\/core["']|\/Users\/|\bS[A-Z2-7]{55}\b/.test(text)) {
      throw new Error("The package mentions the workspace, a private package, a path or a secret");
    }
    return `${files.length} files`;
  });
}

const { evidence } = JSON.parse(readFileSync(`${root}docs/evidence/testnet.json`, "utf8")) as {
  evidence: Evidence[];
};
const paid = (scenario: string) => {
  const { request, transactions } = evidence.find((item) => item.scenario === scenario)!;
  return { request: request!, hash: transactions.at(-1)!.hash };
};

mkdirSync(join(consumer, "app/pay"), { recursive: true });
const write = (file: string, text: string) => writeFileSync(join(consumer, file), text);
write(
  "package.json",
  JSON.stringify({ name: "a-shop", private: true, type: "module", version: "1.0.0" }),
);
write(
  "tsconfig.json",
  JSON.stringify({
    compilerOptions: {
      strict: true,
      noEmit: true,
      target: "es2022",
      lib: ["es2022", "dom", "dom.iterable"],
      module: "esnext",
      moduleResolution: "bundler",
      jsx: "preserve",
      skipLibCheck: true,
      types: ["node", "react"],
    },
    include: ["*.ts", "app"],
  }),
);
write(
  "tsconfig.strict.json",
  JSON.stringify({
    extends: "./tsconfig.json",
    compilerOptions: { skipLibCheck: false, noUncheckedIndexedAccess: true, types: ["node"] },
    include: ["server.ts", "client.ts"],
  }),
);
write(
  "client.ts",
  `import { openCheckout, type CheckoutOutcome } from "@usetotalis/checkout/browser";
export const pay = (url: string): Promise<CheckoutOutcome> => openCheckout(url);
`,
);
write(
  "evidence.json",
  JSON.stringify({
    stellar: paid("combined"),
    base: paid("crossChain"),
    arrived: paid("fromBase"),
  }),
);
write(
  "server.ts",
  `import { readFileSync } from "node:fs";
import { baseAccount, fulfilOnce, memoryStore, Totalis, TotalisError, type PaymentResult } from "@usetotalis/checkout";

const { stellar, base, arrived } = JSON.parse(readFileSync("evidence.json", "utf8"));
const encode = (r: any) =>
  Buffer.from(JSON.stringify([r.version, r.network, r.to, r.asset, r.amount, r.title, r.reference, r.expiresAt, r.nonce, r.merchantName ?? null, r.returnUrl ?? null])).toString("base64url");
const check = (label: string, good: boolean) => {
  if (!good) throw new Error(label);
  console.log("  " + label);
};

const shop = new Totalis({ network: "testnet", account: stellar.request.to });
const fresh = shop.createPayment({ amount: "24.50", title: "Print", reference: "A-1" });
check("creates a payment link", fresh.url === \`https://totalis-checkout.vercel.app/pay/\${fresh.token}\`);
const open: PaymentResult = await shop.verifyPayment(fresh.token, { amount: "24.50", reference: "A-1" });
check("reports an unpaid order as open", open.status === "open");

const order = { amount: stellar.request.amount, reference: stellar.request.reference };
const [a, b] = await Promise.all([
  shop.verifyPayment(encode(stellar.request), order),
  shop.verifyPayment(encode(stellar.request), { ...order, hash: stellar.hash }),
]);
check("finds a real payment on testnet with and without its hash",
  a.status === "paid" && b.status === "paid" && a.hash === stellar.hash && b.hash === stellar.hash);
let shipped = 0;
const store = memoryStore();
await Promise.all(Array.from({ length: 20 }, () => fulfilOnce(store, a.id, async () => void shipped++)));
check("ships once for twenty confirmations", shipped === 1);

const refused = await shop.verifyPayment(encode(stellar.request), { ...order, amount: "9" }).catch((e: unknown) => e);
check("refuses a token for a different amount", refused instanceof TotalisError && refused.code === "invalid_request");

const [, chain, address] = base.request.to.split(":");
check("writes Base addresses the same way", baseAccount("testnet", address) === \`eip155:\${chain}:\${address}\`);
const onBase = new Totalis({ network: "testnet", account: base.request.to });
const delivered = await onBase.verifyPayment(encode(base.request), { amount: base.request.amount, reference: base.request.reference });
check("finds a real payment delivered on Base Sepolia", delivered.status === "paid" && delivered.settledOn === "Base Sepolia");

const fromBase = await shop.verifyPayment(encode(arrived.request), { amount: arrived.request.amount, reference: arrived.request.reference });
check("finds a real payment that a customer sent from Base",
  fromBase.status === "paid" && fromBase.hash === arrived.hash && fromBase.payer.startsWith("eip155:84532:"));

const mainnet = new Totalis({ network: "mainnet", account: stellar.request.to });
check("keeps mainnet and testnet apart",
  await mainnet.verifyPayment(encode(stellar.request), order).then(() => false, (e) => e instanceof TotalisError));
`,
);
write(
  "app/layout.tsx",
  `export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
`,
);
write(
  "app/page.tsx",
  `"use client";
import { openCheckout, type CheckoutOutcome } from "@usetotalis/checkout/browser";
export default function Page() {
  const pay = async () => {
    const outcome: CheckoutOutcome = await openCheckout(fetch("/pay").then((r) => r.text()));
    console.log(outcome.status);
  };
  return <button onClick={() => void pay()}>Pay</button>;
}
`,
);
write(
  "app/pay/route.ts",
  `import { Totalis } from "@usetotalis/checkout";
const totalis = new Totalis({ network: "testnet", account: "${paid("combined").request.to}" });
export function GET() {
  return new Response(totalis.createPayment({ amount: "1", title: "Print", reference: "B-1" }).url);
}
`,
);

step("installs with npm", () => {
  const extras = ["next@16.4.5", "react@19.3.1", "react-dom@19.3.1"];
  const types = ["typescript@5.9.3", "tsx@4", "@types/node@22", "@types/react@19.3.0"];
  run("npm", ["install", "--no-audit", "--no-fund", target, ...extras, ...types]);
});

const checks: [string, string[]][] = [
  ["types are complete under strict settings", ["tsc", "-p", "tsconfig.strict.json"]],
  ["works on a server, against live testnet", ["tsx", "server.ts"]],
  ["builds into a production Next.js app", ["next", "build"]],
];
const results = await Promise.all(
  checks.map(async ([label, args]) => {
    try {
      const { stdout } = await promisify(execFile)("npx", args, { cwd: consumer });
      console.log(`OK    ${label}`);
      if (args[0] === "tsx") console.log(stdout.trimEnd());
      return true;
    } catch (error) {
      const { stdout, stderr } = error as { stdout: string; stderr: string };
      console.error(`FAIL  ${label}\n${stdout}${stderr}`);
      return false;
    }
  }),
);
console.log(`\nThe separate project is in ${consumer}`);
if (results.includes(false)) process.exit(1);
