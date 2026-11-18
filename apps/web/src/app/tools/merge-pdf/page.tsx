import type { Metadata } from "next";
import { Container } from "@/components/ui/Container";
import { MergeTool } from "@/components/tools/MergeTool";

export const metadata: Metadata = {
  title: "Merge PDF",
  description: "Combine several PDF files into one document, in the order you choose.",
};

export default function MergePdfPage() {
  return (
    <Container className="max-w-3xl py-14 sm:py-20">
      <h1 className="text-center text-3xl font-semibold tracking-tight sm:text-5xl">Merge PDF</h1>
      <p className="mx-auto mt-4 mb-10 max-w-xl text-center text-lg text-muted">
        Combine several PDFs into one document. Add your files, put them in order, and merge.
      </p>
      <MergeTool />
    </Container>
  );
}