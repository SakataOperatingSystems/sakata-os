export default function BusinessLoading() {
  return (
    <div
      role="status"
      aria-label="Loading Business OS workspace"
      className="mx-auto max-w-7xl animate-pulse px-6 py-10"
    >
      <div className="h-4 w-56 rounded bg-slate-800" />
      <div className="mt-5 h-12 w-72 rounded bg-slate-800" />
      <div className="mt-3 h-5 max-w-xl rounded bg-slate-900" />
      <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <div
            key={index}
            className="h-32 rounded-2xl border border-slate-800 bg-slate-900"
          />
        ))}
      </div>
      <p className="sr-only">Loading Business OS workspace...</p>
    </div>
  );
}
