import Link from "next/link";
import { FileStack } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { SITE } from "@/lib/site";

const PRODUCT = [
  { href: "/#tools", label: "All tools" },
  { href: "/#ai", label: "AI assistant" },
  { href: "/#security", label: "Security" },
  { href: "/#pricing", label: "Pricing" },
  { href: "/account", label: "Account" },
];

const LEGAL_LINKS = [
  { href: "/privacy", label: "Privacy policy" },
  { href: "/terms", label: "Terms of service" },
];

export function Footer() {
  return (
    <footer className="border-t border-border bg-surface">
      <Container className="grid gap-10 py-14 md:grid-cols-[1.5fr_1fr_1fr]">
        <div>
          <div className="flex items-center gap-2.5 font-semibold">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-white">
              <FileStack className="h-4 w-4" aria-hidden />
            </span>
            <span className="text-lg">{SITE.name}</span>
          </div>
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted">
            A modern workspace for PDFs, Office files, images and AI-assisted document work.
          </p>
        </div>

        <nav aria-label="Product">
          <h3 className="text-sm font-semibold">Product</h3>
          <ul className="mt-4 space-y-3 text-sm text-muted">
            {PRODUCT.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="transition-colors hover:text-foreground">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Legal">
          <h3 className="text-sm font-semibold">Legal</h3>
          <ul className="mt-4 space-y-3 text-sm text-muted">
            {LEGAL_LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="transition-colors hover:text-foreground">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </Container>
      <div className="border-t border-border">
        <Container className="flex flex-col gap-2 py-6 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>© {SITE.year} {SITE.name}. All rights reserved.</p>
          <p>Preview build: tools are released phase by phase.</p>
        </Container>
      </div>
    </footer>
  );
}