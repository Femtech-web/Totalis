import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import {
  Account,
  Address,
  Networks,
  Operation,
  rpc,
  TransactionBuilder,
  type xdr,
} from "@stellar/stellar-sdk";
import { ensureFunded, loadKeys, network } from "./accounts";

const WASM = new URL(
  "../../contracts/settlement/target/wasm32v1-none/release/totalis_settlement.wasm",
  import.meta.url,
);
const DEPLOYMENT = new URL("../../packages/core/src/deployments/testnet.json", import.meta.url);

const server = new rpc.Server(network.rpcUrl);
const deployer = loadKeys().sponsor;

async function invoke(operation: xdr.Operation): Promise<rpc.Api.GetSuccessfulTransactionResponse> {
  const account = await ensureFunded(deployer.publicKey());
  const transaction = await server.prepareTransaction(
    new TransactionBuilder(new Account(account.id, account.sequence), {
      fee: "100000",
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(operation)
      .setTimeout(120)
      .build(),
  );
  transaction.sign(deployer);
  const sent = await server.sendTransaction(transaction);
  const result = await server.pollTransaction(sent.hash, { attempts: 40 });
  if (result.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw new Error(`Transaction ${sent.hash} ended as ${result.status}`);
  }
  console.log(sent.hash);
  return result;
}

const wasm = readFileSync(WASM);
const wasmHash = createHash("sha256").update(wasm).digest();
await invoke(Operation.uploadContractWasm({ wasm }));
const created = await invoke(
  Operation.createCustomContract({ address: new Address(deployer.publicKey()), wasmHash }),
);
const settlementContract = Address.fromScVal(created.returnValue!).toString();

const deployment = JSON.parse(readFileSync(DEPLOYMENT, "utf8")) as Record<string, string | null>;
writeFileSync(
  DEPLOYMENT,
  `${JSON.stringify(
    { ...deployment, settlementContract, settlementWasmHash: wasmHash.toString("hex") },
    null,
    2,
  )}\n`,
);
console.log(settlementContract, wasmHash.toString("hex"));
