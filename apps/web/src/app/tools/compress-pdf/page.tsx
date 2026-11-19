import type { Metadata } from "next";
import { Container } from "@/components/ui/Container";
import { CompressTool } from "@/components/tools/CompressTool";

export const metadata: Metadata = {
  title: "Compress PDF",
  description: "Reduce the size of a PDF by recompressing its images.",
};

export default function CompressPdfPage() {
  return (
    <Container className="max-w-3xl py-14 sm:py-20">
      <h1 className="text-center text-3xl font-semibold tracking-tight sm:text-5xl">Compress PDF</h1>
      <p className="mx-auto mt-4 mb-10 max-w-xl text-center text-lg text-muted">
        Reduce the file size of a PDF. Choose how much quality to trade for space.
      </p>
      <CompressTool />
    </Container>
  );
}