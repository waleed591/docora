import type { Metadata } from "next";
import { Container } from "@/components/ui/Container";
import { SplitTool } from "@/components/tools/SplitTool";

export const metadata: Metadata = {
  title: "Split PDF",
  description: "Split a PDF into separate files by page range, or one file per page.",
};

export default function SplitPdfPage() {
  return (
    <Container className="max-w-3xl py-14 sm:py-20">
      <h1 className="text-center text-3xl font-semibold tracking-tight sm:text-5xl">Split PDF</h1>
      <p className="mx-auto mt-4 mb-10 max-w-xl text-center text-lg text-muted">
        Separate a PDF into smaller files by page range, or into one file per page.
      </p>
      <SplitTool />
    </Container>
  );
}