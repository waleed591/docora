"use client";

import { useEffect, useRef, useState } from "react";
import { Lock, X } from "lucide-react";
import { buttonStyles } from "@/components/ui/button-styles";
import { MAX_PASSWORD, MIN_PASSWORD, passwordProblem } from "@/lib/editor/protect";

interface Props {
  /** Whether a password is already set, so it can be removed. */
  hasPassword: boolean;
  onApply: (password: string | null) => void;
  onClose: () => void;
}

const inputClass = "mt-1.5 h-10 w-full rounded-lg border border-border bg-background px-3 text-sm";

/** Chooses a password for the saved file. It is sent to the server only when you save. */
export function ProtectDialog({ hasPassword, onApply, onClose }: Props) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [shown, setShown] = useState(false);
  const [touched, setTouched] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);

  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    dialogRef.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") closeRef.current();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const problem = passwordProblem(password, confirm);
  const type = shown ? "text" : "password";

  function submit() {
    setTouched(true);
    if (problem === null) onApply(password);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="protect-title"
        tabIndex={-1}
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-border bg-surface p-5 shadow-pop outline-none"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="protect-title" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <Lock className="h-5 w-5" aria-hidden />
            Protect with a password
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-foreground">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        <form
          className="mt-3"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <label htmlFor="protect-password" className="block text-sm font-medium">
            Password ({MIN_PASSWORD} to {MAX_PASSWORD} characters)
          </label>
          <input
            id="protect-password"
            type={type}
            value={password}
            maxLength={MAX_PASSWORD + 20}
            autoComplete="new-password"
            onChange={(event) => setPassword(event.target.value)}
            className={inputClass}
          />

          <label htmlFor="protect-confirm" className="mt-3 block text-sm font-medium">
            Type it again
          </label>
          <input
            id="protect-confirm"
            type={type}
            value={confirm}
            maxLength={MAX_PASSWORD + 20}
            autoComplete="new-password"
            onChange={(event) => setConfirm(event.target.value)}
            className={inputClass}
          />

          <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" checked={shown} onChange={(event) => setShown(event.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
            Show the password
          </label>

          {touched && problem && (
            <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">
              {problem}
            </p>
          )}

          <ul className="mt-4 list-disc space-y-1.5 pl-5 text-xs text-muted">
            <li>
              <strong className="text-foreground">If you forget this password, the file can&apos;t be opened.</strong> Nobody can recover it, including us.
            </li>
            <li>The file is encrypted with AES-256 as the last step of saving, after every edit, stamp and redaction.</li>
            <li>The password is sent to the server only to encrypt this file. It isn&apos;t stored or logged.</li>
            <li>An encrypted file can&apos;t be previewed on the result screen. It still downloads normally.</li>
            <li>Only the new file is protected. Your original, and any earlier copies, are not.</li>
          </ul>

          <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            {hasPassword && (
              <button type="button" onClick={() => onApply(null)} className={buttonStyles({ variant: "ghost", size: "sm" })}>
                Remove password
              </button>
            )}
            <button type="button" onClick={onClose} className={buttonStyles({ variant: "secondary", size: "sm" })}>
              Cancel
            </button>
            <button type="submit" disabled={problem !== null} className={buttonStyles({ size: "sm" })}>
              Use on save
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}