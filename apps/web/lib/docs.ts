export interface DocPage {
  /** Empty for the first page. */
  slug: string;
  title: string;
  description: string;
}

export const DOC_GROUPS: readonly { title: string; pages: readonly DocPage[] }[] = [
  {
    title: "Start",
    pages: [
      {
        slug: "",
        title: "Introduction",
        description: "What Totalis does, what works today and where to begin.",
      },
      {
        slug: "quickstart",
        title: "Quickstart",
        description: "Take a test payment on your own site in about ten minutes.",
      },
      {
        slug: "examples",
        title: "Examples",
        description: "A complete shop, and snippets for common servers.",
      },
    ],
  },
  {
    title: "Integrate",
    pages: [
      {
        slug: "checkout",
        title: "Add the checkout",
        description: "Open the checkout from a bundled site, plain HTML or a link.",
      },
      {
        slug: "verify",
        title: "Verify and fulfil",
        description: "Confirm an order on your server, and ship it once.",
      },
      {
        slug: "sdk",
        title: "SDK reference",
        description: "Every option, method and result in @usetotalis/checkout.",
      },
      {
        slug: "http-api",
        title: "HTTP API",
        description: "Check a payment from any language.",
      },
      {
        slug: "errors",
        title: "Statuses and errors",
        description: "What each status and error code means, and what to do.",
      },
    ],
  },
  {
    title: "How customers pay",
    pages: [
      {
        slug: "assets",
        title: "Assets and networks",
        description: "What can fund a payment, and why some assets cannot.",
      },
      {
        slug: "credit",
        title: "Credit",
        description: "Borrowing the missing part against something the customer keeps.",
      },
    ],
  },
  {
    title: "How you get paid",
    pages: [
      {
        slug: "cross-chain",
        title: "USDC on Base",
        description: "Customers pay on Stellar, you receive on Base.",
      },
      {
        slug: "cash-out",
        title: "Local currency",
        description: "Turning what you received into money in a bank account.",
      },
    ],
  },
  {
    title: "Operate",
    pages: [
      {
        slug: "configuration",
        title: "Host it yourself",
        description: "Settings, spending limits, the mainnet pilot and the stop switch.",
      },
      {
        slug: "security",
        title: "Security and limits",
        description: "What is guaranteed, by whom, and what is not.",
      },
    ],
  },
];

export const DOC_PAGES = DOC_GROUPS.flatMap(({ pages }) => pages);

export const docPath = (slug: string) => (slug ? `/docs/${slug}` : "/docs");
