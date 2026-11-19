"use client";

import { useState } from "react";
import { Field, inputClass } from "@/components/tools/fields";
import { SinglePdfTool } from "@/components/tools/SinglePdfTool";
import { startUnlock } from "@/lib/api";

export function UnlockTool() {
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  return (
    <SinglePdfTool
      uploadEndpoint="/api/uploads/locked"
      uploadPrompt="Drag and drop your password-protected PDF here"
      start={(file) => startUnlock(file.id, password)}
      canRun={confirmed}
      runLabel="Unlock PDF"
      busyLabel="Unlocking your PDF…"
      doneTitle="Your PDF is unlocked"
      doneMessage={() => "The password has been removed from your PDF."}
      resetLabel="Unlock another PDF"
      onReset={() => {
        setPassword("");
        setShow(false);
        setConfirmed(false);
      }}
      optionsTitle="Unlock"
      options={() => (
        <>
          <Field
            id="unlock-password"
            label="Password"
            hint="Leave this blank if the PDF opens without a password but has restrictions, such as no printing or copying."
          >
            <input
              id="unlock-password"
              type={show ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              maxLength={128}
              autoComplete="off"
              className={inputClass}
            />
          </Field>
          <label className="flex cursor-pointer items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={show}
              onChange={(e) => setShow(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            Show password
          </label>
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-surface-2 p-4 text-sm">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]"
            />
            <span>I own this document or have permission to remove its password or restrictions.</span>
          </label>
        </>
      )}
    />
  );
}