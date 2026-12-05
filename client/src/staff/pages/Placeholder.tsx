/** Stands in for a screen that is still being built. Only reachable by typing its address. */
export default function Placeholder({ title }: { title: string }) {
  return (
    <div className="sa-page">
      <h1 style={{ fontSize: 30 }}>{title}</h1>
      <p style={{ color: 'var(--sa-muted)' }}>This screen is being rebuilt.</p>
    </div>
  );
}
