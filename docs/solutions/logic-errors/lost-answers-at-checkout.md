# A lost answer at checkout: double sales and spent vouchers

**Symptom.** The till saved a sale but the screen said "Can't reach the till computer". Closing Payment and charging
again saved a second sale. In the same way, a voucher could be marked used with no sale behind it, and every retry was
then refused with "already been applied". Separately, Payment crashed on any device that opened the till over plain
`http://<address>`, while the same page worked on `localhost`.

**Cause.**
- The key that makes a retry safe was made by the Payment window, so closing the window lost it.
- The screen used the voucher first and saved the sale second, in two requests. Anything that failed between them left
  the voucher spent.
- `crypto.randomUUID` only exists on secure pages. `localhost` counts as secure, so testing there hid it.

**Fix.** The key lives on the cart (`Cart.checkoutKey`). One request does everything, in this order: check the sale,
claim the free drink, use the voucher under the same key, save. The API accepts the same key again
(`customer_vouchers.use_key`). `randomUuid` in `packages/core` works on every page.

**Prevention.**
- Keep a retry key with the thing being bought, never with the window that sends it.
- Several writes that belong together go in one server request, with the one that cannot be taken back last.
- When a retry finds saved work, compare it with what was asked. If it differs, say what was saved.
- Test the till over the wifi address, not only `localhost`, and drop the answer to a request that did save.
