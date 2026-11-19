"use client";

import { useState } from "react";
import { Field, inputClass, pagesLabel } from "@/components/tools/fields";
import { SinglePdfTool } from "@/components/tools/SinglePdfTool";
import { buttonStyles } from "@/components/ui/button-styles";
import { startReorder } from "@/lib/api";

export function ReorderTool() {
  const [order, setOrder] = useState("");

  return (
    <SinglePdfTool
      start={(file) => startReorder(file.id, order)}
      canRun={order.trim().length > 0}
      runLabel="Reorder pages"
      busyLabel="Reordering pages…"
      doneTitle="Your pages are reordered"
      doneMessage={() => "Your PDF has its pages in the new order."}
      resetLabel="Reorder another PDF"
      onReset={() => setOrder("")}
      options={(file) => {
        const count = file.pages ?? 1;
        return (
          <>
            <Field
              id="page-order"
              label="New page order"
              hint={`This document has ${pagesLabel(file.pages)}. List every page exactly once. Ranges can run backwards, so 5-1 reverses five pages.`}
            >
              <input
                id="page-order"
                type="text"
                value={order}
                onChange={(e) => setOrder(e.target.value)}
                placeholder="3, 1, 2"
                autoComplete="off"
                className={inputClass}
              />
            </Field>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setOrder(`${count}-1`)}
                className={buttonStyles({ variant: "secondary", size: "sm" })}
              >
                Reverse order
              </button>
              <button
                type="button"
                onClick={() => setOrder(`1-${count}`)}
                className={buttonStyles({ variant: "secondary", size: "sm" })}
              >
                Current order
              </button>
            </div>
          </>
        );
      }}
    />
  );
}