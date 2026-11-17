import { Container } from "@/components/ui/Container";
import { Reveal } from "@/components/ui/Reveal";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { ToolCard } from "@/components/ToolCard";
import { TOOLS } from "@/lib/site";

export function PopularTools() {
  const popular = TOOLS.filter((t) => t.popular);
  return (
    <section id="tools" className="py-20 sm:py-24">
      <Container>
        <SectionHeading
          eyebrow="Popular tools"
          title="The tools people reach for first"
          description="Each tool is released only once it has been tested end to end on real files."
        />
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {popular.map((tool, i) => (
            <Reveal key={tool.slug} delay={(i % 4) * 0.05}>
              <ToolCard tool={tool} />
            </Reveal>
          ))}
        </div>
      </Container>
    </section>
  );
}