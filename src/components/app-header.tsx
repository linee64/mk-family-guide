"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const LINKS = [
  { href: "/", label: "Главная" },
  { href: "/chat", label: "Чат" },
  { href: "/admin", label: "Кабинет" },
] as const;

export function AppHeader({ extra }: { extra?: ReactNode }) {
  const pathname = usePathname();
  return (
    <header className="app-header">
      <Link href="/" className="brand-lockup">
        <strong>MK Family</strong>
        <span>AI-гид и кабинет · Актобе</span>
      </Link>
      <nav className="app-nav" aria-label="Основная навигация">
        {LINKS.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className={`app-nav-link ${pathname === link.href ? "is-active" : ""}`}
          >
            {link.label}
          </Link>
        ))}
        {extra}
      </nav>
    </header>
  );
}
