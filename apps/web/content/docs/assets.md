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

**Sell part of it.** Ordinary balances always go first, and Totalis sells only what they cannot cover. The checkout says that it is selling part of an investment, and asks for consent. The customer can also choose to keep another balance and sell more of the investment instead.

**Borrow against it.** The investment stays theirs and is locked as collateral. This works [on testnet only](/docs/credit) for now.

| Asset                 | Issuer             | For a 5 USDC payment, on 29 December 2026                     |
| --------------------- | ------------------ | ------------------------------------------------------------- |
| USTRY, CETES, TESOURO | Etherfuse          | Could be spent, up to roughly 40 to 130 USDC at a time        |
| USDY                  | Ondo               | Could be spent. Not offered to US persons                     |
| GILTS, EUROB, KTB     | Etherfuse          | Too few buyers. Left out                                      |
| BENJI                 | Franklin Templeton | No open market. Redeemed through the issuer                   |
| SPXU, TECH, EQTY      | WisdomTree         | Nobody is buying them on Stellar. Redeemed through the issuer |

You hold a token from the issuer, not the bond or the share itself. The issuer's terms apply.

These results are quotes from the live market, not completed payments. They change through the day, and the [assets page](/assets) checks them every minute.

### Tokenized shares

WisdomTree's three funds hold company shares and are genuine. WisdomTree approves every holder, and nobody was offering to buy them on Stellar's market when we looked, so they cannot pay for anything on mainnet today. If buyers appear, checkout can use them, and still asks the customer first.

### Practice assets

On testnet, two practice wallets hold tokens that Totalis issues so you can see the whole flow. They have no value and are not investments.

- **TBILL** stands in for a treasury token, priced like USTRY.
- **SHARE** stands in for a share fund. Its issuer approves each holder, as WisdomTree does.

> We do not list tokens of single companies. Every one we found on Stellar using codes such as TSLA, AAPL or NVDA came from an issuer we could not verify.

## Networks

| Network         | Payments                                        | What it is for                                       |
| --------------- | ----------------------------------------------- | ---------------------------------------------------- |
| Stellar testnet | Open                                            | Test money. Balances, credit, and Base both ways     |
| Base Sepolia    | Open                                            | Test USDC, to pay with or to receive                 |
| Stellar mainnet | [Invited accounts](/docs/configuration#mainnet) | Up to 8 USDC a payment. Prices are live for everyone |
| Base            | [Invited accounts](/docs/configuration#mainnet) | Paying a mainnet request with USDC, up to 8 USDC     |

Testnet assets have no value. The checkout always shows which network it is on.

## What you can receive

On Stellar, any asset your account accepts. On Base, only USDC issued by Circle.

Addresses that need a memo, such as exchange deposit addresses, cannot receive payments. The memo carries the payment's id.
