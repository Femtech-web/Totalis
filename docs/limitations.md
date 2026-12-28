# What Totalis does not do

**Payments are testnet only.** Mainnet is used for read-only quotes and for the study. The settlement
contract has not been audited.

**Failed payments cost a fee.** No assets move, but Stellar still charges for a failed transaction.
The sponsor pays it.

**Completed payments are final.** Totalis cannot reverse or recover them. Refunds are between the
merchant and the customer.

**Credit covers a gap, nothing else.** It works when the shortfall is in the merchant's asset, and
cannot be mixed with converting other balances in the same payment. Repaying the loan happens in
Blend, not here.

**Credit is not available on mainnet today.** On 28 December 2026 all three Blend pools we read had
borrowing paused or frozen. We show credit on testnet only and do not offer it elsewhere.

**Testnet prices for collateral are not real.** Blend's test oracle valued XLM at $0.42 when it traded
near $0.11. The checkout says so in the loan details.

**The test euro is ours.** Nobody was selling Circle's test EURC, so we issue a stand-in and refresh
its price from mainnet. The test USDC is the one Blend's testnet pool lends, not Circle's.

**Tokenized treasuries are candidates, not a promise.** USTRY, CETES, TESOURO, USDY and BENJI are
recognized on mainnet. Whether a holder can spend one depends on their issuer's authorization and on
someone buying it at a fair price at that moment. Very little of them is posted as collateral, and we
have not demonstrated a payment backed by one.

**Two people can race on one link.** If two customers pay the same link within the same few seconds,
the credit contract refuses the second. Two balance payments could both succeed, and the merchant
would refund one. Create one request per order.

**Shared deposit addresses cannot receive.** Exchange addresses that need a memo are refused, because
the memo carries the request id.

**A closed window is not a cancelled order.** A customer may close the checkout right after approving.
Check the order again before its request expires.

**Rate limits are basic.** The demo endpoints limit each caller per server instance. Sponsoring real
fees would need a budget per merchant.

**Not built:** paying from other chains, cashing out to local currency, recurring payments.
