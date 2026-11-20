import { Sparkles } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { Reveal } from "@/components/ui/Reveal";
import { UploadZone } from "@/components/UploadZone";
import { SITE } from "@/lib/site";

const FORMATS = ["PDF", "Word", "Excel", "PowerPoint", "JPG", "PNG", "WebP"];

export function Hero() {
  return (
    <section className="relative overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="bg-grid absolute inset-0 opacity-60" />
        <div className="absolute -top-40 left-1/2 h-[480px] w-[780px] -translate-x-1/2 rounded-full bg-gradient-to-r from-indigo-500/25 via-violet-500/20 to-pink-500/20 blur-3xl" />
      </div>

      <Container className="relative pt-16 pb-20 text-center sm:pt-24 sm:pb-28">
        <Reveal>
          <span className="inline-flex items-center gap-2 rounded-full border border-border bg-surface/80 px-3.5 py-1.5 text-sm text-muted shadow-sm backdrop-blur">
            <Sparkles className="h-4 w-4 text-accent-text" aria-hidden />
            Preview build · tools launching phase by phase
          </span>
        </Reveal>

        <Reveal delay={0.05}>
          <h1 className="mx-auto mt-6 max-w-4xl text-4xl font-semibold tracking-tight text-balance sm:text-6xl sm:leading-[1.05]">
            Every document task, <span className="gradient-text">finished in seconds.</span>
          </h1>
        </Reveal>

        <Reveal delay={0.1}>
          <p className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-muted text-pretty sm:text-xl">
            {SITE.description}
          </p>
        </Reveal>

        <Reveal delay={0.15} className="mx-auto mt-12 max-w-3xl">
          <div id="upload">
            <UploadZone />
          </div>
        </Reveal>

        <Reveal delay={0.2}>
          <ul className="mt-8 flex flex-wrap items-center justify-center gap-2" aria-label="Supported formats">
            {FORMATS.map((f) => (
              <li key={f} className="rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-muted">
                {f}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-muted">Converting PDFs back to Word, Excel and PowerPoint is coming soon.</p>
        </Reveal>
      </Container>
    </section>
  );
}