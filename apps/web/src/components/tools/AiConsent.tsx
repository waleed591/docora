import type { AiInfo } from "@/lib/ai-api";

/** What is sent, and the box to agree. Written from what the server says is the active provider. */
export function AiConsent({
  info,
  checked,
  onChange,
  disabled,
  perQuestion = false,
}: {
  info: AiInfo;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  /** True for chat, where the document text is sent again with every question. */
  perQuestion?: boolean;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface-2 p-4 text-sm">
      <p className="font-medium">What is sent</p>
      {info.external ? (
        <div className="mt-1 space-y-2 text-muted">
          <p>
            The text of up to 50 pages (about 60,000 characters) of this PDF will be{" "}
            <strong className="text-foreground">sent to {info.label}</strong>, an outside service. It leaves this server
            {perQuestion ? ", and it is sent again with every question you ask" : ""}.
          </p>
          <ul className="list-disc space-y-1 pl-5 text-xs">
            <li>
              If the document holds personal or confidential details you don&apos;t want shared, black them out first with the redaction tool in Edit
              PDF, and use the saved copy here.
            </li>
            <li>Only the text is sent, not the file itself. Scans have no text, and aren&apos;t sent.</li>
            <li>How {info.label} handles what it receives is set by its own terms, which can differ between free and paid use. Read them and our privacy policy before agreeing.</li>
          </ul>
        </div>
      ) : (
        <p className="mt-1 text-muted">
          The text of up to 50 pages (about 60,000 characters) of this PDF is passed to <strong className="text-foreground">{info.label}</strong> on this
          server. It is not an AI model. Nothing is sent to any outside service.
        </p>
      )}
      <label className="mt-3 flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]"
        />
        <span>
          {info.external
            ? `I agree to the text of this document being sent to ${info.label}.`
            : "I agree to the text of this document being passed to the tool as described."}
        </span>
      </label>
    </div>
  );
}