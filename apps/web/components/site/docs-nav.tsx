import Link from "next/link";
import { DOC_GROUPS, DOC_PAGES, docPath } from "@/lib/docs";

interface Props {
  current: string;
  sections: readonly { id: string; title: string }[];
}

export function DocsNav(props: Props) {
  const title = DOC_PAGES.find(({ slug }) => slug === props.current)?.title;
  return (
    <>
      <details className="group border-y border-line lg:hidden">
        <summary className="flex min-h-12 items-center justify-between">
          <span>
            <span className="text-slate">Docs: </span>
            {title}
          </span>
          <span
            aria-hidden="true"
            className="text-[20px] text-slate transition-transform group-open:rotate-45"
          >
            +
          </span>
        </summary>
        <nav aria-label="Documentation" className="pb-5">
          <Pages {...props} />
        </nav>
      </details>
      <nav
        aria-label="Documentation"
        className="sticky top-6 hidden max-h-[calc(100dvh-3rem)] self-start overflow-y-auto pb-6 [scrollbar-width:none] lg:block"
      >
        <Pages {...props} />
      </nav>
    </>
  );
}

function Pages({ current, sections }: Props) {
  return DOC_GROUPS.map((group) => (
    <section key={group.title} className="not-first:mt-5">
      <h2 className="text-[13px] text-slate">{group.title}</h2>
      <ul className="mt-1">
        {group.pages.map(({ slug, title }) => (
          <li key={slug}>
            <Link
              href={docPath(slug)}
              aria-current={slug === current ? "page" : undefined}
              className="flex min-h-8 items-center text-graphite transition-colors hover:text-ink aria-[current=page]:font-medium aria-[current=page]:text-ink max-lg:min-h-11"
            >
              {title}
            </Link>
            {slug === current && sections.length > 1 && (
              <ul className="mb-2 border-l border-mist text-[14px]">
                {sections.map(({ id, title }) => (
                  <li key={id}>
                    <a
                      href={`#${id}`}
                      className="block py-1 pl-3 leading-snug text-slate transition-colors hover:text-ink"
                    >
                      {title}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </section>
  ));
}
