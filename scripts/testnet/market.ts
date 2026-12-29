import { Asset, Operation, type Keypair, type xdr } from "@stellar/stellar-sdk";
import { getJson, horizonAssetQuery, NETWORKS, NATIVE, toSdkAsset } from "@totalis/core";
import { network, send } from "./accounts";

const mainnet = NETWORKS.mainnet;
const SPREAD = 0.001;
/** Genuine share funds have no market price on Stellar to copy, so this one is made up. */
const SHARE_USD = 12.5;

interface Book {
  bids: { price: string }[];
  asks: { price: string }[];
}

async function book(url: string, base: string, counter: string): Promise<Book> {
  return getJson<Book>(
    `${url}/order_book?${horizonAssetQuery("selling", base)}&${horizonAssetQuery("buying", counter)}&limit=5`,
  );
}

async function mainnetMid(base: string, counter: string): Promise<number> {
  const { bids, asks } = await book(mainnet.horizonUrl, base, counter);
  if (!bids[0] || !asks[0]) throw new Error("No mainnet reference price");
  return (Number(bids[0].price) + Number(asks[0].price)) / 2;
}

const price = (value: number) => value.toFixed(7);

export interface TestAssets {
  usdc: string;
  euro: string;
  /** Our practice investment. Nobody sells Etherfuse's sandbox tokens in useful amounts. */
  treasury: string;
  /** Our practice share fund. */
  share: string;
  /** Blend's own test dollar. It has no other market, and credit payments are made in it. */
  blendUsdc: string;
}

/**
 * Makes markets only where testnet has none: our three practice tokens, and Blend's test dollar. All but
 * the share fund are quoted at today's mainnet prices. Circle's USDC trades against XLM in a deep public pool that
 * belongs to nobody here, so its testnet price is whatever that pool says.
 */
export async function refreshMarket(maker: Keypair, assets: TestAssets): Promise<void> {
  const { usdc, euro, treasury, share, blendUsdc } = assets;
  const ustry = mainnet.assets.find(({ code }) => code === "USTRY")!.id;
  const [xlmUsd, eurUsd, billUsd] = await Promise.all([
    mainnetMid(NATIVE, mainnet.circleUsdc),
    mainnetMid(mainnet.assets[2]!.id, mainnet.circleUsdc),
    mainnetMid(ustry, mainnet.circleUsdc),
  ]);
  const pairs = [
    { base: euro, counter: usdc, mid: eurUsd, baseSize: 900, counterSize: 900 },
    { base: treasury, counter: usdc, mid: billUsd, baseSize: 900, counterSize: 600 },
    { base: share, counter: usdc, mid: SHARE_USD, baseSize: 90, counterSize: 600 },
    { base: euro, counter: blendUsdc, mid: eurUsd, baseSize: 900, counterSize: 600 },
    { base: NATIVE, counter: blendUsdc, mid: xlmUsd, baseSize: 9_000, counterSize: 900 },
  ];

  const open = await getJson<{
    _embedded: { records: { id: string; selling: HorizonAsset; buying: HorizonAsset }[] };
  }>(`${network.horizonUrl}/accounts/${maker.publicKey()}/offers?limit=200`);
  const cancel: xdr.Operation[] = open._embedded.records.map((offer) =>
    Operation.manageSellOffer({
      selling: assetOf(offer.selling),
      buying: assetOf(offer.buying),
      amount: "0",
      price: "1",
      offerId: offer.id,
    }),
  );

  const others = await Promise.all(
    pairs.map(({ base, counter }) => book(network.horizonUrl, base, counter)),
  );
  const place = pairs.flatMap(({ base, counter, mid, baseSize, counterSize }, index) => {
    const noOwnOffers = cancel.length === 0;
    const bestAsk = noOwnOffers ? Number(others[index]!.asks[0]?.price ?? Infinity) : Infinity;
    const bestBid = noOwnOffers ? Number(others[index]!.bids[0]?.price ?? 0) : 0;
    const bid = Math.min(mid * (1 - SPREAD), bestAsk * 0.9995);
    const ask = Math.max(mid * (1 + SPREAD), bestBid * 1.0005);
    return [
      Operation.createPassiveSellOffer({
        selling: toSdkAsset(counter),
        buying: toSdkAsset(base),
        amount: counterSize.toFixed(7),
        price: price(1 / bid),
      }),
      Operation.createPassiveSellOffer({
        selling: toSdkAsset(base),
        buying: toSdkAsset(counter),
        amount: baseSize.toFixed(7),
        price: price(ask),
      }),
    ];
  });
  if (cancel.length) {
    await send(maker, cancel);
    return refreshMarket(maker, assets);
  }
  const hash = await send(maker, place);
  console.log(
    `market refreshed at XLM $${xlmUsd.toFixed(4)}, EURC $${eurUsd.toFixed(4)}, TBILL $${billUsd.toFixed(4)}: ${hash}`,
  );
}

/**
 * Buys Etherfuse's own sandbox TESOURO for the faucet from whoever sells it on testnet's public
 * market. Very little is for sale, so expect this to fail once it is gone.
 */
export async function buyInvestment(
  faucet: Keypair,
  tesouro: string,
  amount: string,
): Promise<string> {
  const destAsset = toSdkAsset(tesouro);
  const { _embedded } = await getJson<{
    _embedded: { records: { source_amount: string; path: HorizonAsset[] }[] };
  }>(
    `${network.horizonUrl}/paths/strict-receive?source_assets=native&destination_amount=${amount}&destination_asset_type=${destAsset.getAssetType()}&destination_asset_code=${destAsset.getCode()}&destination_asset_issuer=${destAsset.getIssuer()}`,
  );
  const [best] = _embedded.records.sort((a, b) => +a.source_amount - +b.source_amount);
  if (!best) throw new Error("Nobody is selling TESOURO on testnet right now");
  const sendMax = (Number(best.source_amount) * 1.05).toFixed(7);
  return send(faucet, [
    Operation.changeTrust({ asset: destAsset }),
    Operation.pathPaymentStrictReceive({
      sendAsset: Asset.native(),
      sendMax,
      destination: faucet.publicKey(),
      destAsset,
      destAmount: amount,
      path: best.path.map(assetOf),
    }),
  ]);
}

interface HorizonAsset {
  asset_type: string;
  asset_code?: string;
  asset_issuer?: string;
}

const assetOf = (record: HorizonAsset) =>
  record.asset_type === "native"
    ? Asset.native()
    : new Asset(record.asset_code!, record.asset_issuer!);
