"use client";

import { useEffect } from "react";
import { reportClientError } from "../lib/reportError";

// Catches errors nothing else handled (uncaught exceptions, rejected promises) and logs them on the server
export default function ClientErrorReporter() {
  useEffect(() => {
    const onError = (event) => {
      reportClientError(event.error || new Error(event.message), {
        source: "window.onerror",
        context: { file: event.filename, line: event.lineno, column: event.colno },
      });
    };
    const onRejection = (event) => {
      const reason = event.reason instanceof Error ? event.reason : new Error(String(event.reason));
      reportClientError(reason, { source: "unhandledrejection" });
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  return null;
}
