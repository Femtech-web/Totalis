# Testnet evidence

Every row is a real run on Stellar testnet, recorded by `pnpm evidence` in
[testnet.json](testnet.json) with balances before and after. `pnpm evidence:verify` then checks each
transaction against the public ledger, and Base's where the merchant is paid there, using plain
HTTP and none of Totalis's own code.

| What was shown | Passed | Transaction | Run at (UTC) |
| --- | --- | --- | --- |
| A customer who holds none of the merchant's currency pays the exact amount in it. | Yes | [`4c412142`](https://stellar.expert/explorer/testnet/tx/4c41214260a435d5eb4b45855f95d9f9df6c81138b5ad39c19828a019f2d6094) | 2026-12-29 05:52 |
| A payment that no single balance can fund completes by combining balances. | Yes | [`82a1152e`](https://stellar.expert/explorer/testnet/tx/82a1152e0aea75b529d31c619507c0547472f6f2a42f0fb53cbe2cc07514bf5a) | 2026-12-29 00:59 |
| When one conversion fails, the earlier ones are undone and no balance changes. | Yes | [`6b7cc0b5`](https://stellar.expert/explorer/testnet/tx/6b7cc0b58c2e07835719e0c04bc8fc9d56af9366d04b5828d40674b17433c86f) | 2026-12-29 00:59 |
| An expired quote is refused by our server and, without it, by Stellar itself. | Yes | Refused before the ledger | 2026-12-29 00:59 |
| A customer with no spendable XLM can pay, because the fee is sponsored. | Yes | [`3c24fea0`](https://stellar.expert/explorer/testnet/tx/3c24fea02600d11306a4f8a6bfcb6249ad0ad16b1e1c61eac231c96d3dacdd80) | 2026-12-29 00:59 |
| A customer pays with their USDC plus a loan against XLM they keep, and cannot settle the same request twice. | Yes | [`232f80c0`](https://stellar.expert/explorer/testnet/tx/232f80c0e0339a309a5f1a07348097389cd6cec07e13dc5805548b4d2756ecee) | 2026-12-29 00:59 |
| A credit payment that fails leaves no loan, no locked collateral and no payment. | Yes | [`51de6c34`](https://stellar.expert/explorer/testnet/tx/51de6c34b638635bfc7276abdfeddc2aea1c7132c1e16f19d0cf5751c13b62b0) | 2026-12-29 00:59 |
| Two customers pay the same request in the same moment. The ledger takes one and returns the other whole. | Yes | [`ecef3afd`](https://stellar.expert/explorer/testnet/tx/ecef3afdab441ea69f9716476679ddff93920c1ff9619022b33676ea9aef8747), [`96f6e885`](https://stellar.expert/explorer/testnet/tx/96f6e88585af84e18bf849385a2bd6ec8ae4563dd165ece5731f125dc196e139) | 2026-12-29 00:59 |
| A request already paid from a balance cannot be paid again with a loan. | Yes | [`78c95a57`](https://stellar.expert/explorer/testnet/tx/78c95a57351d9a72ff2df4421ad71be841a8006782386c8e57e9595f326224dc) | 2026-12-29 00:59 |
| A customer pays with several Stellar balances and the merchant receives exact USDC on Base. | Yes | [`be31e406`](https://stellar.expert/explorer/testnet/tx/be31e406c36f79c3c363208e2e694cf2abb822f8999f3031e2b860f8ca36bcc2), [`ffad559d`](https://stellar.expert/explorer/testnet/tx/ffad559d8df80df4f48ab8920940612db162b2565e5ed5ba1c3bd05d7fcdea04), [`0x22943fb0` on Base Sepolia](https://sepolia.basescan.org/tx/0x22943fb0dad67cbe60d399fb308120ac742893e8a2338e87fd2c04240fbe1453) | 2026-12-29 00:59 |
| SANDBOX: a merchant cashes out USDC through the Stellar test anchor, which reports the payout complete. No bank is paid. | Yes | [`0d96846c`](https://stellar.expert/explorer/testnet/tx/0d96846c3044f565dc56b18c7c1a9307e6f1276614b9e29ee9dc050d83fc8791) | 2026-12-29 00:59 |
| SANDBOX ASSET: a customer pays partly by selling some of a tokenized treasury, issued by Etherfuse's own sandbox, and keeps the rest. | Yes | [`f3f5af0a`](https://stellar.expert/explorer/testnet/tx/f3f5af0a120fdb3d6f6d72dea909ef407735e00c27b9ac39cff8ffa2f847f8ba) | 2026-12-29 00:53 |
| STAND-IN ASSET: a customer pays by selling part of a share fund whose issuer approves every holder, and can no longer once the issuer withdraws that approval. | Yes | [`b8df01f7`](https://stellar.expert/explorer/testnet/tx/b8df01f789fa2e2f63cfb34f3c665d3da5d1727e81ce11be07f09e805a22f60d) | 2026-12-29 06:19 |
| STAND-IN ASSET: the practice wallet does the same with an investment token we issue ourselves, so anyone can try it. | Yes | [`417bd16a`](https://stellar.expert/explorer/testnet/tx/417bd16ae57d555b00b069f494d2e15ff3ebaca16989f517a406cde9787987da) | 2026-12-29 05:10 |
| A customer pays with USDC on Base, and the merchant receives the full amount on Stellar, once. | Yes | [`0x511d48b5` on Base Sepolia](https://sepolia.basescan.org/tx/0x511d48b5ea61af243c7264273426d26b23892862f25be68f97f15417f1711c9a), [`c1d8d116`](https://stellar.expert/explorer/testnet/tx/c1d8d116237d2072dc16abff45c0aa2094f14658942b2c27e996ffb001f7be48) | 2026-12-29 05:26 |
| Money sent but not yet claimed is claimed and spent with one approval. | Yes | [`c57a754b`](https://stellar.expert/explorer/testnet/tx/c57a754b5d5fe8e897de24cd2156c715e3fc5a589036baee0e35da0bba7d0689) | 2026-12-29 00:59 |
| A separate shop sells a print, confirms it on its own server and resists cheating. | Yes | [`aa51ef3b`](https://stellar.expert/explorer/testnet/tx/aa51ef3b1cfa31110c7c0582e48947a75e6fa1ea532c2cb592568cb888fb232c) | 2026-12-29 07:47 |

The failed payments are meant to fail. They are on the ledger as failed transactions with no effects:
only the sponsor's network fee was used.

Settlement contract: [`CANOJ25XBHVVKQNLJ2I772KKWU4NKJBWOFGCF5CJHTA6G46RCBUVD2TM`](https://stellar.expert/explorer/testnet/contract/CANOJ25XBHVVKQNLJ2I772KKWU4NKJBWOFGCF5CJHTA6G46RCBUVD2TM)

Testnet is reset from time to time. After a reset these links stop working, and
`pnpm testnet:setup && pnpm testnet:deploy && pnpm evidence` records a fresh set.
