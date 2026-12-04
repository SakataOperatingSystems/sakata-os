"use client";

import { useEffect } from "react";

export default function BusinessError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error("Business OS workspace failed to load.", error);
  }, [error]);

  return (
    <section
      role="alert"
      className="mx-auto my-10 max-w-3xl rounded-2xl border border-rose-400/30 bg-rose-950/30 p-6 text-white"
    >
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-rose-300">
        Business OS
      </p>
      <h1 className="mt-3 text-2xl font-semibold">Workspace unavailable</h1>
      <p className="mt-2 text-sm leading-6 text-slate-300">
        The workspace could not be loaded. Your tasks have not been changed.
        Try again, or return to Applications if the issue continues.
      </p>
      <button
        type="button"
        onClick={() => retry()}
        className="mt-5 rounded-xl bg-violet-300 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-violet-200"
      >
        Try again
      </button>
    </section>
  );
}
