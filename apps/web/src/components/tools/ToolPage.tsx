import { Container } from "@/components/ui/Container";

interface Props {
  title: string;
  description: string;
  children: React.ReactNode;
}

export function ToolPage({ title, description, children }: Props) {
  return (
    <Container className="max-w-4xl py-6 sm:py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
        <p className="mt-1.5 max-w-2xl text-muted">{description}</p>
      </div>
      {children}
    </Container>
  );
}