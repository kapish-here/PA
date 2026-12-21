export function Hero({
  compact,
  theme,
  greeting,
  name,
  dateLabel,
  onRefresh,
}: {
  compact?: boolean;
  theme: "dark" | "light";
  greeting: string;
  name: string;
  dateLabel: string;
  onRefresh?: () => void;
}) {
  const src = theme === "light" ? "/day.jpg" : "/night.jpg";
  return (
    <div className={`hero${compact ? " compact" : ""}`}>
      <img src={src} alt="" />
      <div className="hero-fade" />
      <div className="hero-copy">
        <h1>
          {greeting}, {name}
        </h1>
        <p>{dateLabel}</p>
      </div>
      {onRefresh ? (
        <button className="refresh" onClick={onRefresh} aria-label="Refresh">
          ↻
        </button>
      ) : null}
    </div>
  );
}
