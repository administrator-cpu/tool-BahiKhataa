"use client";

import { useEffect } from "react";
import { reportClientError } from "./common/lib/reportError";

// Shown when a page crashes while rendering; the error is logged on the server
export default function PageError({ error, reset }) {
  useEffect(() => {
    reportClientError(error, { source: "page-crash", context: error?.digest ? { digest: error.digest } : undefined });
  }, [error]);

  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center gap-4 p-6 text-center">
      <h2 className="text-xl font-black text-slate-900">Something went wrong on this page</h2>
      <p className="text-sm text-slate-500 max-w-md">The error has been logged. Try again, and if it keeps happening, share what you were doing with the team.</p>
      <div className="flex gap-3">
        <button onClick={() => reset()} className="px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-bold">Try again</button>
        <button onClick={() => (window.location.href = "/dashboard")} className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-bold">Go to dashboard</button>
      </div>
    </div>
  );
}
