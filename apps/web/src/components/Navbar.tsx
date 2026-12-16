"use client";

import Link from "next/link";
import { useState } from "react";
import { FileStack, Menu, X } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { ThemeToggle } from "@/components/ThemeToggle";
import { buttonStyles } from "@/components/ui/button-styles";
import { useAccount } from "@/hooks/useAccount";
import { SITE } from "@/lib/site";

const LINKS = [
  { href: "/#tools", label: "Tools" },
  { href: "/#ai", label: "AI assistant" },
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#pricing", label: "Pricing" },
  { href: "/#faq", label: "FAQ" },
];

export function Navbar() {
  const [open, setOpen] = useState(false);
  const account = useAccount();
  const accountLabel = account.status === "signed-in" ? "Account" : "Sign in";

  return (
    <header className="sticky top-0 z-50 border-b border-border/60 bg-background/80 backdrop-blur-xl">
      <Container className="flex h-16 items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight" aria-label={`${SITE.name} home`}>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm">
            <FileStack className="h-4 w-4" aria-hidden />
          </span>
          <span className="text-lg">{SITE.name}</span>
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className={buttonStyles({ variant: "ghost", size: "sm" })}>
              {l.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link href="/account" className={buttonStyles({ variant: "ghost", size: "sm", className: "hidden sm:inline-flex" })}>
            {accountLabel}
          </Link>
          <Link href="/#upload" className={buttonStyles({ size: "sm", className: "hidden sm:inline-flex" })}>
            Get started
          </Link>
          <button
            type="button"
            className={buttonStyles({ variant: "ghost", size: "sm", className: "w-9 px-0 md:hidden" })}
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls="mobile-menu"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X className="h-5 w-5" aria-hidden /> : <Menu className="h-5 w-5" aria-hidden />}
          </button>
        </div>
      </Container>

      {open && (
        <nav id="mobile-menu" aria-label="Mobile" className="border-t border-border bg-background md:hidden">
          <Container className="flex flex-col gap-1 py-3">
            {LINKS.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                onClick={() => setOpen(false)}
                className="rounded-lg px-3 py-3 text-base font-medium text-foreground hover:bg-surface-2"
              >
                {l.label}
              </Link>
            ))}
            <Link
              href="/account"
              onClick={() => setOpen(false)}
              className="rounded-lg px-3 py-3 text-base font-medium text-foreground hover:bg-surface-2"
            >
              {accountLabel}
            </Link>
            <Link href="/#upload" onClick={() => setOpen(false)} className={buttonStyles({ className: "mt-2" })}>
              Get started
            </Link>
          </Container>
        </nav>
      )}
    </header>
  );
}