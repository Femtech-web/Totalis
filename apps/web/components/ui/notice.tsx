import type { ReactNode } from "react";

export function Notice({
  tone = "info",
  title,
  children,
}: {
  tone?: "info" | "alert";
  title?: string;
  children: ReactNode;
}) {
  const alert = tone === "alert";
  return (
    <div
      role={alert ? "alert" : "status"}
      className={`border-l-2 px-4 py-3.5 text-[14px] ${alert ? "border-alert bg-alert-wash" : "border-slate bg-wash"}`}
    >
      {title && <p className="font-medium">{title}</p>}
      <div className="text-graphite">{children}</div>
    </div>
  );
}
