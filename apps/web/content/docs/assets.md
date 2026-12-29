Listing an asset only makes it a candidate. Whether someone can spend it is decided by their account and by the market when they pay.

See [live results for every asset](/assets), or [check a wallet](/app/power).

## What can fund a payment

An asset is used when all of these hold:

- **We know its issuer.** Assets are matched by issuer, never by name. Anyone can issue a token called USDC, or TSLA.
- **The holder may move it.** Some issuers approve each holder, and can freeze a balance.
- **It is free to spend.** Totalis leaves out the XLM reserve and anything tied up in offers.
- **Someone will buy it at a fair price.** If converting would lose more than 3%, it is left out, even if the wallet shows a large balance.

## Investments

Some Stellar assets represent government bonds or funds. There are two separate ways to use one, and the customer has to agree to either.

**Sell part of it.** Totalis converts just enough to cover the bill. The checkout says that it is selling part of an investment, and asks for consent first.

**Borrow against it.** The investment stays theirs and is locked as collateral. No lending pool on mainnet currently accepts new loans, so this [cannot be done today](/docs/credit).

| Asset                 | Issuer             | For a 5 USDC payment, on 29 December 2026              |
| --------------------- | ------------------ | ------------------------------------------------------ |
| USTRY, CETES, TESOURO | Etherfuse          | Could be spent, up to roughly 40 to 130 USDC at a time |
| USDY                  | Ondo               | Could be spent. Not offered to US persons              |
| GILTS, EUROB, KTB     | Etherfuse          | Too few buyers. Left out                               |
| BENJI                 | Franklin Templeton | No open market. Redeemed through the issuer            |

You hold a token from the issuer, not the bond or the share itself. The issuer's terms apply.

The mainnet results are quotes, not payments. On testnet we have run one payment from start to finish that sold part of a TESOURO balance, using the sandbox token Etherfuse issues itself. Nobody sells enough of it there for everyone to try, so the "Money in an investment" practice wallet holds TBILL, a stand-in we issue and price like USTRY. [See it on the ledger](https://stellar.expert/explorer/testnet/tx/f3f5af0a120fdb3d6f6d72dea909ef407735e00c27b9ac39cff8ffa2f847f8ba).

> We do not support tokenized company shares or index funds. Every asset we found on Stellar using the codes TSLA, AAPL, NVDA, SPY or QQQ came from an issuer we could not verify.

## Networks

| Network         | Payments                                        | What it is for                                   |
| --------------- | ----------------------------------------------- | ------------------------------------------------ |
| Stellar testnet | Open                                            | Test money. Balances, credit and Base settlement |
| Stellar mainnet | [Closed](/docs/configuration#the-mainnet-pilot) | Live prices and balances, read only              |
| Base Sepolia    | Open                                            | Where you receive test USDC                      |
| Base            | Closed                                          |                                                  |

Testnet assets are worthless copies. The checkout always shows which network it is on.

## What you can receive

On Stellar, any asset your account accepts. On Base, only USDC issued by Circle.

Addresses that need a memo, such as exchange deposit addresses, cannot receive payments. The memo carries the payment's id.
