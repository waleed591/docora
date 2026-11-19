import { Container } from "@/components/ui/Container";

interface Props {
  title: string;
  description: string;
  children: React.ReactNode;
}

export function ToolPage({ title, description, children }: Props) {
  return (
    <Container className="max-w-3xl py-14 sm:py-20">
      <h1 className="text-center text-3xl font-semibold tracking-tight sm:text-5xl">{title}</h1>
      <p className="mx-auto mt-4 mb-10 max-w-xl text-center text-lg text-muted">{description}</p>
      {children}
    </Container>
  );
}