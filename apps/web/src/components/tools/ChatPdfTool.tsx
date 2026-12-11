"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2, Send } from "lucide-react";
import { AiConsent } from "@/components/tools/AiConsent";
import { SingleFileUpload } from "@/components/tools/SingleFileUpload";
import { buttonStyles } from "@/components/ui/button-styles";
import type { UploadedFile } from "@/lib/api";
import { askPdf, getAiInfo, type AiInfo, type ChatMessage } from "@/lib/ai-api";

interface Message extends ChatMessage {
  cited?: number[];
}

interface Scope {
  used: number;
  total: number;
  truncated: boolean;
}

type InfoState = { kind: "loading" } | { kind: "ready"; info: AiInfo } | { kind: "unavailable"; message: string };

const HISTORY_TURNS = 6;
const MAX_TURN_CHARS = 4000;

export function ChatPdfTool() {
  const [info, setInfo] = useState<InfoState>({ kind: "loading" });
  const [file, setFile] = useState<UploadedFile | null>(null);
  const [consent, setConsent] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scope, setScope] = useState<Scope | null>(null);
  const endRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    let cancelled = false;
    getAiInfo()
      .then((loaded) => {
        if (!cancelled) setInfo({ kind: "ready", info: loaded });
      })
      .catch((caught: unknown) => {
        if (!cancelled) setInfo({ kind: "unavailable", message: caught instanceof Error ? caught.message : "The AI service isn't available right now." });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages, busy]);

  const ready = info.kind === "ready" ? info.info : null;
  const canAsk = file !== null && ready !== null && consent && !busy;

  async function send() {
    const question = draft.trim();
    if (!question || !file || !ready || !consent || busy) return;
    const history: ChatMessage[] = messages.slice(-HISTORY_TURNS).map(({ role, text }) => ({ role, text: text.slice(0, MAX_TURN_CHARS) }));
    setMessages((previous) => [...previous, { role: "user", text: question }]);
    setDraft("");
    setBusy(true);
    setError(null);
    try {
      const result = await askPdf(file.id, question, history, ready.provider);
      setMessages((previous) => [...previous, { role: "assistant", text: result.answer, cited: result.cited_pages }]);
      setScope({ used: result.pages_used, total: result.pages_total, truncated: result.truncated });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The question couldn't be answered.");
    } finally {
      setBusy(false);
    }
  }

  if (info.kind === "unavailable") {
    return (
      <div role="alert" className="flex items-start gap-3 rounded-xl border border-red-500/40 bg-red-500/5 px-4 py-3 text-sm">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" aria-hidden />
        <p>{info.message}</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <SingleFileUpload
        onChange={(next) => {
          setFile(next);
          setMessages([]);
          setScope(null);
          setError(null);
        }}
        disabled={busy}
        prompt="Drag and drop the PDF you want to ask about"
      />

      {file && ready && <AiConsent info={ready} checked={consent} onChange={setConsent} disabled={busy} perQuestion />}

      {file && ready && consent && (
        <section className="space-y-3 rounded-2xl border border-border bg-surface p-5 shadow-card" aria-label="Chat">
          <ol className="max-h-[28rem] space-y-3 overflow-y-auto" aria-live="polite">
            {messages.length === 0 && (
              <li className="text-sm text-muted">Ask anything about the document. Answers cite the pages they came from, so you can check them.</li>
            )}
            {messages.map((message, index) => (
              <li key={index} className={message.role === "user" ? "flex justify-end" : "flex justify-start"}>
                <div
                  className={
                    message.role === "user"
                      ? "max-w-[85%] rounded-2xl bg-accent-soft px-4 py-2 text-sm"
                      : "max-w-[85%] rounded-2xl border border-border bg-surface-2 px-4 py-2 text-sm"
                  }
                >
                  <p className="whitespace-pre-wrap leading-relaxed">{message.text}</p>
                  {message.cited && message.cited.length > 0 && (
                    <p className="mt-1.5 text-xs text-muted">Pages cited: {message.cited.join(", ")}</p>
                  )}
                </div>
              </li>
            ))}
            {busy && (
              <li className="flex items-center gap-2 text-sm text-muted" role="status">
                <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />
                Reading the document…
              </li>
            )}
            <li ref={endRef} aria-hidden />
          </ol>

          {error && (
            <div role="alert" className="flex items-start gap-3 rounded-xl border border-red-500/40 bg-red-500/5 px-4 py-3 text-sm">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" aria-hidden />
              <p>{error}</p>
            </div>
          )}

          <form
            className="flex items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void send();
            }}
          >
            <div className="flex-1">
              <label htmlFor="chat-question" className="sr-only">
                Your question
              </label>
              <textarea
                id="chat-question"
                value={draft}
                rows={2}
                maxLength={1000}
                disabled={!canAsk && !busy ? false : busy}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void send();
                  }
                }}
                placeholder="Ask a question… (Enter to send, Shift+Enter for a new line)"
                className="w-full rounded-lg border border-border bg-background p-3 text-sm disabled:opacity-60"
              />
            </div>
            <button type="submit" disabled={!canAsk || draft.trim() === ""} className={buttonStyles({ size: "md" })}>
              <Send className="h-4 w-4" aria-hidden />
              Ask
            </button>
          </form>

          {scope && (
            <p className="text-xs text-muted">
              Reading {scope.used} of {scope.total} page{scope.total === 1 ? "" : "s"}.
              {scope.truncated && " The document is longer than the limit, so only the start is used."} Answers
              {ready.external ? " from an AI service can contain mistakes" : " are the sentences that best match your words"}. Check the cited pages before
              relying on them.
            </p>
          )}
        </section>
      )}

      {!file && <p className="text-center text-sm text-muted">Add a PDF to get started.</p>}
      {file && ready && !consent && <p className="text-center text-sm text-muted">Tick the box above to agree before asking.</p>}
    </div>
  );
}