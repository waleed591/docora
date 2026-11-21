import { CheckCircle2, Download, RotateCcw } from "lucide-react";
import { PdfResultPreview } from "@/components/pdf/PdfResultPreview";
import { buttonStyles } from "@/components/ui/button-styles";

interface Props {
  title: string;
  message: string;
  downloadHref: string;
  /** Every tool labels its download with the real file name, which is how a PDF result is recognised. */
  downloadLabel: string;
  resetLabel: string;
  onReset: () => void;
  /** Overrides the automatic preview. Pass false to show none. */
  children?: React.ReactNode;
}

export function ResultCard({ title, message, downloadHref, downloadLabel, resetLabel, onReset, children }: Props) {
  const resultIsPdf = downloadLabel.toLowerCase().endsWith(".pdf");

  return (
    <div className="rounded-3xl border border-border bg-surface p-8 text-center shadow-card sm:p-12">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-green-500/10 text-green-600 dark:text-green-400">
        <CheckCircle2 className="h-7 w-7" aria-hidden />
      </span>
      <h2 className="mt-5 text-2xl font-semibold tracking-tight">{title}</h2>
      <p className="mt-2 text-muted">{message}</p>
      {children !== undefined ? children : resultIsPdf ? <PdfResultPreview url={downloadHref} /> : null}
      <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
        <a href={downloadHref} className={buttonStyles({ size: "lg" })}>
          <Download className="h-5 w-5" aria-hidden />
          {downloadLabel}
        </a>
        <button type="button" onClick={onReset} className={buttonStyles({ variant: "secondary", size: "lg" })}>
          <RotateCcw className="h-4 w-4" aria-hidden />
          {resetLabel}
        </button>
      </div>
      <p className="mt-6 text-xs text-muted">Files are deleted automatically after a short time.</p>
    </div>
  );
}