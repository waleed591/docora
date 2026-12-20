import type { Metadata } from "next";
import { EditorWorkspace } from "@/components/editor/EditorWorkspace";

export const metadata: Metadata = {
  title: "Edit PDF",
  description: "View your PDF, add text, shapes, images and annotations, redact, and save a new copy.",
};

export default function Page() {
  return (
    <div className="mx-auto w-full max-w-[110rem] px-3 py-3 sm:px-4">
      <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 className="text-xl font-semibold tracking-tight">Edit PDF</h1>
        <p className="text-sm text-muted">Your original is never changed. Saving makes a new copy.</p>
      </div>
      <EditorWorkspace />
    </div>
  );
}