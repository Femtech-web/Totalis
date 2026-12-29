"use client";

import { useEffect } from "react";

/** Makes every `[data-copy]` button on the page copy the code beside it. */
export function CopyCode() {
  useEffect(() => {
    const copy = async (event: MouseEvent) => {
      const button = (event.target as Element | null)?.closest<HTMLElement>("[data-copy]");
      const code = button?.closest("figure")?.querySelector("pre")?.textContent;
      if (!button || !code) return;
      const done = await navigator.clipboard.writeText(code).then(
        () => "Copied",
        () => "Select it to copy",
      );
      button.textContent = done;
      setTimeout(() => (button.textContent = "Copy"), 1_600);
    };
    document.addEventListener("click", copy);
    return () => document.removeEventListener("click", copy);
  }, []);
  return null;
}
