export default function GamesLoading() {
  return (
    <div className="max-w-5xl mx-auto space-y-8 animate-pulse">
      <div className="h-24 rounded-2xl bg-white/[0.04]" />
      <div className="grid gap-5 sm:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-56 rounded-3xl bg-white/[0.04]" />
        ))}
      </div>
    </div>
  );
}
