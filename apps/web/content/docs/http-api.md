You can use Totalis without our package. The API has no key, because everything it returns is already public on the ledger.

## Check a payment

```bash Terminal
curl "https://totalis-checkout.vercel.app/api/status?request=$TOKEN"
```

Add `&tx=<hash>` when you know the transaction. It makes the lookup faster.

```json Response
{
  "id": "6d7425caf3fada74...",
  "status": "paid",
  "receipt": {
    "hash": "da20a10831196aac...",
    "received": "24.5000000",
    "payer": "GBPYZAVP...",
    "paidAt": "2026-12-29T00:05:12Z",
    "method": "balances",
    "legs": [{ "asset": "USDC:GBBD...", "spent": "4.0000000", "delivered": "4.0000000" }]
  },
  "duplicates": [],
  "request": {
    "network": "testnet",
    "to": "GD4D6CGH...",
    "asset": "USDC:GBBD...",
    "amount": "24.5000000",
    "reference": "HPR-1042",
    "expiresAt": 1798588800
  }
}
```

`status` is `open`, `in_transit`, `paid` or `expired`. Payments to Base carry `delivery` instead of `receipt`. A receipt's `method` is `balances`, `credit` or `bridge`, which is USDC sent from Base.

> Compare `network`, `to`, `asset`, `amount` and `reference` with your own order before you ship. Anyone can write a request for a smaller amount and pay it. Then record the `id` in your database before shipping, so that two checks of the same order [ship it once](/docs/verify#ship-it-once).

If you would rather not depend on our server, run [your own copy](/docs/configuration) or use the [SDK](/docs/sdk), which reads the ledger directly.

## Create a payment

A payment link is `https://totalis-checkout.vercel.app/pay/` followed by a token. The token is a JSON array in this order, encoded as base64url without padding:

| Position | Field                     | Example               |
| -------- | ------------------------- | --------------------- |
| 1        | Version                   | `1`                   |
| 2        | Network                   | `"testnet"`           |
| 3        | Account                   | `"GD4D6CGH..."`       |
| 4        | Asset                     | `"USDC:GBBD47IF..."`  |
| 5        | Amount, seven decimals    | `"24.5000000"`        |
| 6        | Title                     | `"Tide Table, A3"`    |
| 7        | Order number              | `"HPR-1042"`          |
| 8        | Expiry, Unix seconds      | `1798588800`          |
| 9        | 16 random hex characters  | `"9f86d081884c7d65"`  |
| 10       | Merchant name, or `null`  | `"Halden Print Room"` |
| 11       | Return address, or `null` | `null`                |

## Python

```python Your server
import base64, json, secrets, time, urllib.parse, urllib.request

CHECKOUT = "https://totalis-checkout.vercel.app"
USDC = "USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"

def create(account, amount, title, reference):
    terms = [1, "testnet", account, USDC, amount, title, reference,
             int(time.time()) + 3600, secrets.token_hex(8), None, None]
    raw = json.dumps(terms).encode()
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")

def is_paid(token, account, amount, reference):
    query = urllib.parse.urlencode({"request": token})
    with urllib.request.urlopen(f"{CHECKOUT}/api/status?{query}") as response:
        answer = json.load(response)
    expected = {"network": "testnet", "to": account, "asset": USDC,
                "amount": amount, "reference": reference}
    matches = expected.items() <= answer["request"].items()
    return matches and answer["status"] == "paid"
```

## See whether payments are open

```bash Terminal
curl "https://totalis-checkout.vercel.app/api/service?network=testnet"
```

`closed` is `null` when payments are open, or a sentence that says why they are not. `base.closed` says the same about paying from Base. On mainnet, add `&account=` for each account to see whether they are `invited`.

## Errors

Errors have a matching HTTP status and this shape. [Every code](/docs/errors#error-codes).

```json Response
{ "error": { "code": "invalid_request", "message": "This payment link is damaged or incomplete." } }
```
