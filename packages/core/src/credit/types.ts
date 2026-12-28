import type { Stroops } from "../amounts";
import type { SupportedAsset } from "../assets/registry";

export interface CreditReserve {
  asset: SupportedAsset | null;
  contractId: string;
  /** Oracle price in US dollars. */
  price: number;
  /** Share of the asset's value that counts towards borrowing. */
  collateralFactor: number;
  /** Multiplier applied to a debt's value. Always one or more. */
  liabilityFactor: number;
  borrowApr: number;
  /** What the pool can still lend before it reaches its utilization limit. */
  available: Stroops;
  /** Room left under the pool's supply cap. */
  supplyRoom: Stroops;
  enabled: boolean;
}

export interface CreditPosition {
  /** US dollars, already weighted by collateral factor. */
  collateralValue: number;
  /** US dollars, already weighted by liability factor. */
  debtValue: number;
  /** Units of the settlement asset already owed. */
  owed: Stroops;
}

export interface CreditMarket {
  pool: { id: string; name: string };
  lending: boolean;
  reserves: CreditReserve[];
  position: CreditPosition;
  oracleTime: number;
}
