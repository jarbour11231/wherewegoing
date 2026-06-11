const TABS = [
  { id: "tonight", label: "Tonight", icon: "✨" },
  { id: "ask", label: "Ask", icon: "💬" },
  { id: "capture", label: "Add", icon: "＋" },
  { id: "review", label: "Review", icon: "🗂️" },
  { id: "pool", label: "Pool", icon: "📚" },
];

export default function BottomNav({ current, onChange, pendingCount }) {
  return (
    <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-ink/10 bg-paper/95 backdrop-blur">
      <div className="mx-auto flex max-w-md justify-around">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => onChange(tab.id)}
            className={`relative flex flex-1 flex-col items-center gap-0.5 py-2 text-xs ${
              current === tab.id ? "text-accent" : "text-ink/50"
            }`}
          >
            <span className="text-lg leading-none">{tab.icon}</span>
            {tab.label}
            {tab.id === "review" && pendingCount > 0 && (
              <span className="absolute right-3 top-1 rounded-full bg-accent px-1.5 text-[10px] text-white">
                {pendingCount}
              </span>
            )}
          </button>
        ))}
      </div>
    </nav>
  );
}
