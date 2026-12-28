export function Code({ children, label }: { children: string; label: string }) {
  return (
    <figure className="border border-line bg-white">
      <figcaption className="border-b border-line px-4 py-2.5 text-[13px] text-slate">
        {label}
      </figcaption>
      <pre
        tabIndex={0}
        className="overflow-x-auto px-4 py-4 font-mono text-[13px] leading-[1.7] text-graphite"
      >
        <code>{children}</code>
      </pre>
    </figure>
  );
}
