# Testnet evidence

Every row is a real run on Stellar testnet, recorded by `pnpm evidence` in
[testnet.json](testnet.json) with balances before and after. `pnpm evidence:verify` then checks each
transaction against the public ledger using plain HTTP and none of Totalis's own code.

| What was shown                                                                                               | Passed | Transaction                                                                                                               | Run at (UTC)     |
| ------------------------------------------------------------------------------------------------------------ | ------ | ------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| A payment that no single balance can fund completes by combining balances.                                   | Yes    | [`34c9b8a7`](https://stellar.expert/explorer/testnet/tx/34c9b8a70c64af0638987de1d633b5eed32b142c2c85751506ffa585279d5d7a) | 2026-12-28 21:44 |
| When one conversion fails, the earlier ones are undone and no balance changes.                               | Yes    | [`1c7f3ddd`](https://stellar.expert/explorer/testnet/tx/1c7f3ddd657c9cd71e15728966fdd236d60ae9dcdd9b9009ef40687b98825042) | 2026-12-28 21:44 |
| An expired quote is refused by our server and, without it, by Stellar itself.                                | Yes    | Refused before the ledger                                                                                                 | 2026-12-28 21:44 |
| A customer with no spendable XLM can pay, because the fee is sponsored.                                      | Yes    | [`f030aaba`](https://stellar.expert/explorer/testnet/tx/f030aabaf6e7804ed79a9b57f6e1552150f312c5d7ba2d6b3ef0b956343e158c) | 2026-12-28 21:44 |
| A customer pays with their USDC plus a loan against XLM they keep, and cannot settle the same request twice. | Yes    | [`d968f220`](https://stellar.expert/explorer/testnet/tx/d968f220249870bfc3a179567368124b15f8b72514f1e1c69fc66a77ea893363) | 2026-12-28 21:44 |
| A credit payment that fails leaves no loan, no locked collateral and no payment.                             | Yes    | [`8ba0f0b3`](https://stellar.expert/explorer/testnet/tx/8ba0f0b3a3a4201a6bdf7fb8482a914a975be34caa480915e78be8ad042f28f0) | 2026-12-28 21:44 |
| Money sent but not yet claimed is claimed and spent with one approval.                                       | Yes    | [`f8115d51`](https://stellar.expert/explorer/testnet/tx/f8115d517b8a852f2f750056ba1594586c6afed4b0039f68565b0daed080869f) | 2026-12-28 21:44 |
| A separate shop sells a print, confirms it on its own server and resists cheating.                           | Yes    | [`df2df602`](https://stellar.expert/explorer/testnet/tx/df2df602d19f217ee5cfc331299fc1d2154524171fc20e48a49319989163edfc) | 2026-12-28 21:44 |

The failed payments are meant to fail. They are on the ledger as failed transactions with no effects:
only the sponsor's network fee was used.

Settlement contract: [`CBRBRLUSJ5QGVPI74TYH3GJ26GQ4U7K2Z4Z2GKTBY3XJWK3HAZROHHZH`](https://stellar.expert/explorer/testnet/contract/CBRBRLUSJ5QGVPI74TYH3GJ26GQ4U7K2Z4Z2GKTBY3XJWK3HAZROHHZH)

Testnet is reset from time to time. After a reset these links stop working, and
`pnpm testnet:setup && pnpm testnet:deploy && pnpm evidence` records a fresh set.
