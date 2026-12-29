import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CopyCode } from "@/components/site/copy-code";
import { DocsNav } from "@/components/site/docs-nav";
import { SiteFooter, SiteHeader } from "@/components/site/header";
import { SHELL } from "@/components/site/page";
import { DOC_PAGES, docPath } from "@/lib/docs";
import { GITHUB_URL } from "@/lib/links";
import { renderDoc } from "@/server/docs";

interface Props {
  params: Promise<{ slug?: string[] }>;
}

export const dynamicParams = false;

export const generateStaticParams = () =>
  DOC_PAGES.map(({ slug }) => ({ slug: slug ? [slug] : [] }));

async function findPage(params: Props["params"]) {
  const slug = (await params).slug?.join("/") ?? "";
  const index = DOC_PAGES.findIndex((page) => page.slug === slug);
  const page = DOC_PAGES[index];
  return page ? { page, before: DOC_PAGES[index - 1], after: DOC_PAGES[index + 1] } : notFound();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { page } = await findPage(params);
  return { title: page.slug ? `${page.title}, docs` : "Docs", description: page.description };
}

export default async function DocsPage({ params }: Props) {
  const { page, before, after } = await findPage(params);
  const { html, sections } = await renderDoc(page.slug);
  const source = `${GITHUB_URL}/blob/main/apps/web/content/docs/${page.slug || "introduction"}.md`;
  return (
    <>
      <SiteHeader />
      <div
        className={`${SHELL} grid grid-cols-[minmax(0,1fr)] gap-x-16 gap-y-8 pt-4 lg:grid-cols-[210px_minmax(0,1fr)] lg:pt-10`}
      >
        <DocsNav current={page.slug} sections={sections} />
        <main className="min-w-0 max-w-[780px]">
          <h1 className="text-[clamp(34px,4.6vw,50px)] leading-[1.04] font-medium tracking-[-0.05em]">
            {page.title}
          </h1>
          <p className="mt-3 max-w-[56ch] text-[17px] text-slate">{page.description}</p>
          <article className="doc mt-10" dangerouslySetInnerHTML={{ __html: html }} />
          <nav
            aria-label="Previous and next page"
            className="mt-16 flex flex-wrap justify-between gap-6 border-t border-line pt-6"
          >
            {before ? <Step of={before} label="Previous" /> : <span />}
            {after && <Step of={after} label="Next" end />}
          </nav>
          <p className="mt-10 text-[14px] text-slate">
            <a
              href={source}
              target="_blank"
              rel="noreferrer"
              className="underline decoration-mist underline-offset-4 hover:decoration-slate"
            >
              Suggest a change to this page
            </a>
          </p>
        </main>
      </div>
      <SiteFooter />
      <CopyCode />
    </>
  );
}

function Step({
  of: { slug, title },
  label,
  end = false,
}: {
  of: { slug: string; title: string };
  label: string;
  end?: boolean;
}) {
  return (
    <Link href={docPath(slug)} className={`group ${end ? "text-right" : ""}`}>
      <span className="block text-[14px] text-slate">{label}</span>
      <span className="text-[18px] font-medium tracking-[-0.02em] underline decoration-mist underline-offset-4 group-hover:decoration-ink">
        {title}
      </span>
    </Link>
  );
}
