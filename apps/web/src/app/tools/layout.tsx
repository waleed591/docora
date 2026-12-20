import Link from "next/link";
import { ToolSwitcher } from "@/components/tools/ToolSwitcher";

/** Wraps every page under /tools, so the Switch tool menu is on all of them, however each page is built. */
export default function ToolsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="border-b border-border bg-surface/60">
        <div className="mx-auto flex w-full max-w-[110rem] items-center justify-between gap-3 px-4 py-2">
          <Link href="/#tools" className="text-sm text-muted transition-colors hover:text-foreground">
            All tools
          </Link>
          <ToolSwitcher />
        </div>
      </div>
      {children}
    </>
  );
}