import { Shop } from "@/components/shop";
import { PRINTS } from "@/lib/catalogue";

export default function Home() {
  return (
    <main className="mx-auto max-w-[1080px] px-5 py-10 sm:px-8 sm:py-16">
      <header className="flex flex-wrap items-end justify-between gap-6">
        <h1 className="font-serif text-[clamp(38px,7vw,68px)] leading-[0.98] tracking-[-0.02em]">
          Halden
          <br />
          Print Room
        </h1>
        <p className="max-w-[34ch] text-dust">
          Two inks, one pass each, never quite in register. Printed when you order.
        </p>
      </header>
      <Shop prints={PRINTS} />
      <footer className="mt-20 max-w-[60ch] text-[14px] text-dust">
        A sample shop with its own code and server. It uses the @usetotalis/checkout package and
        test money, and ships nothing.
      </footer>
    </main>
  );
}
