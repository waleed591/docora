import type { Metadata } from "next";
import { EditorWorkspace } from "@/components/editor/EditorWorkspace";

export const metadata: Metadata = {
  title: "Edit PDF",
  description: "View your PDF, add text anywhere on any page, and save a new copy.",
};

export default function Page() {
  return (
    <div className="mx-auto w-full max-w-[100rem] px-4 py-8 sm:px-6">
      <h1 className="text-center text-3xl font-semibold tracking-tight sm:text-4xl">Edit PDF</h1>
      <p className="mx-auto mt-3 mb-6 max-w-2xl text-center text-muted">
        View your PDF, add text, shapes, drawings, images and signatures anywhere on any page, then save a new copy. Your original is never changed.
      </p>
      <EditorWorkspace />
    </div>
  );
}