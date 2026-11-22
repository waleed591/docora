"use client";

import { useState } from "react";
import { Field, inputClass } from "@/components/tools/fields";
import { SinglePdfTool } from "@/components/tools/SinglePdfTool";
import { startProtect } from "@/lib/api";

export function ProtectTool() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);

  const mismatch = confirm.length > 0 && password !== confirm;
  const valid = password.length >= 4 && password === confirm;

  return (
    <SinglePdfTool
      start={(file) => startProtect(file.id, password)}
      canRun={valid}
      previewResult={false}
      runLabel="Protect PDF"
      busyLabel="Encrypting your PDF…"
      doneTitle="Your PDF is protected"
      doneMessage={() => "Anyone opening this PDF will need the password you set."}
      resetLabel="Protect another PDF"
      onReset={() => {
        setPassword("");
        setConfirm("");
        setShow(false);
      }}
      optionsTitle="Password"
      options={() => (
        <>
          <Field
            id="protect-password"
            label="Password"
            hint="At least 4 characters. We do not store it and cannot recover it, so keep it somewhere safe."
          >
            <input
              id="protect-password"
              type={show ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              maxLength={128}
              autoComplete="new-password"
              className={inputClass}
            />
          </Field>
          <Field id="protect-confirm" label="Confirm password" hint={mismatch ? "The passwords do not match." : undefined}>
            <input
              id="protect-confirm"
              type={show ? "text" : "password"}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              maxLength={128}
              autoComplete="new-password"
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
        </>
      )}
    />
  );
}