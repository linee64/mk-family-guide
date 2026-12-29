import type { HTMLAttributes } from "react";

type Tone = "neutral" | "vip" | "warn" | "ok" | "demo";

export function Badge({
  tone = "neutral",
  className = "",
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return <span className={`ui-badge ui-badge-${tone} ${className}`.trim()} {...props} />;
}
