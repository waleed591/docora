"use client";

import { useEffect, useRef } from "react";
import { takeHandoff } from "@/lib/handoff";

/**
 * Calls onFiles once on mount with any files handed over from the homepage.
 * The timer makes this safe under React Strict Mode, where effects run twice in development.
 */
export function useHandoff(onFiles: (files: File[]) => void): void {
  const callback = useRef(onFiles);
  const claimed = useRef<File[] | null>(null);

  useEffect(() => {
    callback.current = onFiles;
  });

  useEffect(() => {
    const timer = setTimeout(() => {
      if (claimed.current === null) claimed.current = takeHandoff(window.location.pathname);
      if (claimed.current.length > 0) callback.current(claimed.current);
    }, 0);
    return () => clearTimeout(timer);
  }, []);
}