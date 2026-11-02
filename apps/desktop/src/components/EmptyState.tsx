export function EmptyState({
  title,
  description,
  action,
  onAction,
}: {
  title: string;
  description: string;
  action: string;
  onAction: () => void;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon">+</div>
      <h2>{title}</h2>
      <p className="muted">{description}</p>
      <button className="button" onClick={onAction}>
        {action}
      </button>
    </div>
  );
}
