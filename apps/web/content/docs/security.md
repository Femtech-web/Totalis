## Who guarantees what

| Guarantee                                             | Enforced by                                               |
| ----------------------------------------------------- | --------------------------------------------------------- |
| You receive the exact amount, or nothing changes      | Stellar                                                   |
| A payment only counts for the request it was made for | Its id, a hash of every term                              |
| A signed payment cannot be used after three minutes   | Stellar                                                   |
| We cannot redirect or change a payment                | The customer's signature                                  |
| We cannot spend a customer's or merchant's money      | We never have their keys                                  |
| The order is for the right amount                     | **You**, by calling `verifyPayment` with your own records |
| The order ships once                                  | **You**, with a store that claims it                      |

## What we never do

We never ask for a secret key or recovery phrase. We never hold a customer's or merchant's money. If a page claiming to be Totalis asks for either, it is not us.

## Paying twice

Each payment creates a small marker account on Stellar whose address comes from the request's id. An account can only be created once, so a second payment of the same request fails completely and the customer keeps their money. Credit and Base payments use the contract, which keeps its own record.

That leaves some cases you should know about:

- **A loan and a balance payment in the same moment.** The two records are separate. Our server checks both, but within a few seconds of each other both payments could succeed.
- **Payments made outside Totalis.** Nobody can stop someone sending you money directly.
- **A blocked link.** Someone who has the link could create the marker without paying. Nobody can pay that link afterwards, no money is lost, and you create a new one.

`verifyPayment` reports anything extra in `duplicates`. You decide on refunds. Totalis cannot reverse a completed payment.

## Shipping twice

The ledger can stop a second payment. It cannot stop two of your servers from shipping the same order. [Use `fulfilOnce`](/docs/verify#ship-it-once) with a store in your own database.

## Known limits

- The contract has not been audited.
- A failed payment moves nothing, but still costs a small network fee. The checkout pays it.
- Prices come from Stellar's exchange. They can move between the quote and the approval by at most 1% before the payment refuses to go through.
- Our server is needed to pay the network fee. If it is down, nobody can pay, but you can still verify payments, because the SDK reads the ledger directly.
- Limits on the number of requests are per server. They slow abuse and do not stop a determined attacker. The [spending limits](/docs/configuration#spending-limits) cap what that can cost.
- What your customers hold is public on Stellar. Totalis reads it and does not store it.

## Report a problem

Please do not open a public issue for something that could put money at risk. Use [GitHub's private report form](https://github.com/Femtech-web/Totalis/security/advisories/new).

For anything else, [open an issue](https://github.com/Femtech-web/Totalis/issues).
