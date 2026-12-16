import type { Metadata } from "next";
import { RemoveBackgroundTool } from "@/components/tools/RemoveBackgroundTool";
import { ToolPage } from "@/components/tools/ToolPage";

export const metadata: Metadata = { title: "Remove background", description: "Make the background of a picture transparent." };

export default function Page() {
  return (
    <ToolPage title="Remove background" description="Make the background of a picture transparent. Your picture stays on this server.">
      <RemoveBackgroundTool />
    </ToolPage>
  );
}