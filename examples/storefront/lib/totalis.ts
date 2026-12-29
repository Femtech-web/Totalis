import "server-only";
import { Totalis } from "@usetotalis/checkout";

export const totalis = new Totalis({
  network: "testnet",
  account: process.env.SHOP_ACCOUNT ?? "GD4D6CGHHFEASKVYGJBLZUDSGGIDGXPCT3OORHW7PHOPJ27KC26XCGZH",
  merchantName: "Halden Print Room",
  ...(process.env.TOTALIS_CHECKOUT_URL ? { checkoutUrl: process.env.TOTALIS_CHECKOUT_URL } : {}),
});
