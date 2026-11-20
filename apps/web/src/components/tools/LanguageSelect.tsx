"use client";

import { useEffect, useState } from "react";
import { Field, inputClass } from "@/components/tools/fields";
import { getOcrLanguages, type OcrLanguage } from "@/lib/ocr-api";

interface Props {
  id: string;
  value: string;
  onChange: (code: string) => void;
}

export function LanguageSelect({ id, value, onChange }: Props) {
  const [languages, setLanguages] = useState<OcrLanguage[]>([]);

  useEffect(() => {
    let cancelled = false;
    getOcrLanguages()
      .then((result) => {
        if (!cancelled) setLanguages(result.languages);
      })
      .catch(() => {
        /* the default language still works if the list can't load */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (languages.length <= 1) {
    return (
      <p className="text-sm text-muted">
        Recognition language: {languages[0]?.name ?? "English"}. More languages can be added on the server.
      </p>
    );
  }

  return (
    <Field id={id} label="Document language" hint="Choosing the right language makes recognition much more accurate.">
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={inputClass}>
        {languages.map((l) => (
          <option key={l.code} value={l.code}>
            {l.name}
          </option>
        ))}
      </select>
    </Field>
  );
}