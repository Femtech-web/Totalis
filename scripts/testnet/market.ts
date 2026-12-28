import { Asset, Operation, type Keypair, type xdr } from "@stellar/stellar-sdk";
import { getJson, horizonAssetQuery, NETWORKS, NATIVE, toSdkAsset } from "@totalis/core";
import { network, send } from "./accounts";

const mainnet = NETWORKS.mainnet;
const SPREAD = 0.001;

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

/**
 * Quotes testnet markets at today's mainnet prices, so a test payment behaves like a real one.
 * Existing offers by other people are never crossed.
 */
export async function refreshMarket(maker: Keypair, euro: string, usdc: string): Promise<void> {
  const [xlmUsd, eurUsd] = await Promise.all([
    mainnetMid(NATIVE, mainnet.assets[1]!.id),
    mainnetMid(mainnet.assets[2]!.id, mainnet.assets[1]!.id),
  ]);
  const pairs = [
    { base: NATIVE, counter: usdc, mid: xlmUsd, baseSize: 9_000, counterSize: 900 },
    { base: euro, counter: usdc, mid: eurUsd, baseSize: 900, counterSize: 900 },
    { base: NATIVE, counter: euro, mid: xlmUsd / eurUsd, baseSize: 5_000, counterSize: 500 },
  ];

  const open = await getJson<{
    _embedded: { records: { id: string; selling: HorizonAsset; buying: HorizonAsset }[] };
  }>(`${network.horizonUrl}/accounts/${maker.publicKey()}/offers?limit=200`);
  const cancel: xdr.Operation[] = open._embedded.records.map((offer) =>
    Operation.manageSellOffer({
      selling: asset(offer.selling),
      buying: asset(offer.buying),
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
    return refreshMarket(maker, euro, usdc);
  }
  const hash = await send(maker, place);
  console.log(`market refreshed at XLM $${xlmUsd.toFixed(4)}, EURC $${eurUsd.toFixed(4)}: ${hash}`);
}

interface HorizonAsset {
  asset_type: string;
  asset_code?: string;
  asset_issuer?: string;
}

const asset = (record: HorizonAsset) =>
  record.asset_type === "native"
    ? Asset.native()
    : new Asset(record.asset_code!, record.asset_issuer!);
