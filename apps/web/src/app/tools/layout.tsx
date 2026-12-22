import { ToolsToolbar } from "@/components/tools/ToolsToolbar";

/** Wraps every page under /tools, so the tool bar is on all of them, however each page is built. */
export default function ToolsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <ToolsToolbar />
      {children}
    </>
  );
}