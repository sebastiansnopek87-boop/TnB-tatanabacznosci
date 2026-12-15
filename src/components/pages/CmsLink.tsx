import { Link, useRouter } from "@tanstack/react-router";
import type { MouseEvent, ReactNode } from "react";
import { linkTarget } from "@/lib/pages";

type Props = { href: string; className?: string | undefined; children: ReactNode } & Record<string, unknown>;

// One way to open an address stored in the CMS. Internal addresses stay inside the app (also with
// "?" or "#"), https opens a new tab, mailto opens the mail client, anything else is plain text.
export function CmsLink({ href, className, children, ...rest }: Props) {
  const router = useRouter();
  const target = linkTarget(href);
  if (!target) return <span className={className} {...rest}>{children}</span>;
  if (target.kind === "external") {
    return <a href={href} className={className} {...(target.newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})} {...rest}>{children}</a>;
  }
  if (target.plain) return <Link to={href as "/"} className={className} {...rest}>{children}</Link>;
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    // Modified clicks (new tab, download) and clicks the Visual Builder already handled keep the browser default.
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    router.history.push(href);
  };
  return <a href={href} className={className} onClick={onClick} {...rest}>{children}</a>;
}
