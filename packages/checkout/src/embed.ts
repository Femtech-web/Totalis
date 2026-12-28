import { openCheckout } from "./browser";

/**
 * For pages without a build step. Any element with `data-totalis-checkout="<payment url>"` opens
 * the checkout, then fires a bubbling `totalis:paid` or `totalis:closed` event on itself.
 */
document.addEventListener("click", (event) => {
  const trigger = (event.target as Element | null)?.closest<HTMLElement>("[data-totalis-checkout]");
  const url = trigger?.dataset.totalisCheckout;
  if (!trigger || !url) return;
  event.preventDefault();
  void openCheckout(url).then((outcome) => {
    trigger.dispatchEvent(
      new CustomEvent(`totalis:${outcome.status}`, { bubbles: true, detail: outcome }),
    );
  });
});
