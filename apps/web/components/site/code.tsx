import { codeBlock } from "@/server/code";

export async function Code({
  children,
  label,
  language = "ts",
}: {
  children: string;
  label: string;
  language?: string;
}) {
  return (
    <div
      className="min-w-0"
      dangerouslySetInnerHTML={{ __html: await codeBlock(children, language, label) }}
    />
  );
}
