import { Container } from "@/components/ui/Container";
import { Reveal } from "@/components/ui/Reveal";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { ToolCard } from "@/components/ToolCard";
import { CATEGORIES, TOOLS } from "@/lib/site";

export function ToolCategories() {
  return (
    <section className="border-y border-border bg-surface-2/50 py-20 sm:py-24">
      <Container>
        <SectionHeading
          eyebrow="All tools"
          title="One workspace, every document format"
          description="PDF, Office, image, OCR and AI tools, organised so you can find the right one quickly."
        />
        <div className="mt-14 space-y-14">
          {CATEGORIES.map((category) => (
            <div key={category}>
              <h3 className="mb-5 text-lg font-semibold tracking-tight">{category}</h3>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {TOOLS.filter((t) => t.category === category).map((tool) => (
                  <Reveal key={tool.slug}>
                    <ToolCard tool={tool} />
                  </Reveal>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Container>
    </section>
  );
}