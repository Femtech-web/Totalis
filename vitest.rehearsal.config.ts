import { mergeConfig } from "vitest/config";
import base from "./vitest.config.ts";

/** Runs against the live testnet, so it stays out of `pnpm test`. */
const config = mergeConfig(base, { test: { testTimeout: 60_000, hookTimeout: 60_000 } });
config.test!.include = ["apps/web/test/pilot.rehearsal.ts"];
export default config;
