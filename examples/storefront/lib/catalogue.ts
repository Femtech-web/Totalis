export interface Print {
  id: string;
  title: string;
  edition: string;
  price: string;
  /** Two inks, overprinted. */
  inks: [string, string];
  shape: "tide" | "orchard" | "signal";
}

export const PRINTS: Print[] = [
  {
    id: "tide",
    title: "Tide Table",
    edition: "Edition of 80, A3",
    price: "10",
    inks: ["#e4572e", "#2e6f95"],
    shape: "tide",
  },
  {
    id: "orchard",
    title: "Orchard, Late",
    edition: "Edition of 60, A3",
    price: "7.5",
    inks: ["#3f7d52", "#f2a541"],
    shape: "orchard",
  },
  {
    id: "signal",
    title: "Signal Room",
    edition: "Edition of 40, A2",
    price: "11",
    inks: ["#5b4b8a", "#ef6f6c"],
    shape: "signal",
  },
];

export const findPrint = (id: unknown) => PRINTS.find((print) => print.id === id);
