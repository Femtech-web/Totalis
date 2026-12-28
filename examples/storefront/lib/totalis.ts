import "server-only";
import { Totalis } from "@totalis/checkout";

export const totalis = new Totalis({
  checkoutUrl: process.env.TOTALIS_CHECKOUT_URL ?? "http://localhost:3000",
  network: "testnet",
  account: process.env.SHOP_ACCOUNT ?? "GD4D6CGHHFEASKVYGJBLZUDSGGIDGXPCT3OORHW7PHOPJ27KC26XCGZH",
  asset: process.env.SHOP_ASSET ?? "USDC:GATALTGTWIOT6BUDBCZM3Q4OQ4BO2COLOAZ7IYSKPLC2PMSOPPGF5V56",
  merchantName: "Halden Print Room",
});
