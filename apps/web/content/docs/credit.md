A customer who would rather not sell can borrow the missing part against something they keep. The loan is between them and [Blend](https://blend.capital), an open lending protocol. You are paid in full straight away, and never see the loan.

> **Testnet only.** The lending pools on mainnet that could be used were paused or frozen on 29 December 2026, and the contract has not been independently audited. Totalis does not offer credit there.

## What the customer sees

Credit is never chosen for them. Before they can continue, the checkout shows:

- how much they borrow, and the yearly rate
- how much collateral is locked
- how far its price can fall before Blend may sell it
- a separate box to tick

## What happens

One contract call does all of it, or none of it:

1. The customer's own balance goes to you.
2. Their collateral goes into Blend.
3. Blend sends the borrowed part straight to you.
4. The contract compares balances, and cancels everything unless you gained exactly the amount due.

The contract keeps nothing. It has no owner, no settings and no way to be upgraded.

## Limits

- It covers a gap in the asset you asked for. It cannot be combined with converting other balances in the same payment, because Stellar does not allow a contract call beside other operations.
- Loans are planned for a health factor of 1.6. Blend can sell collateral below 1.
- Repaying happens in Blend's own app, not here.
- To accept it on testnet, ask to be paid in the test dollar that Blend lends:

```ts Your server
const totalis = new Totalis({
  network: "testnet",
  account: "G...",
  asset: "USDC:GATALTGTWIOT6BUDBCZM3Q4OQ4BO2COLOAZ7IYSKPLC2PMSOPPGF5V56",
});
```

[Try it with a practice wallet](/try?wallet=credit).
