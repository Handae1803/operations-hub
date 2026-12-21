import Link from "next/link";

/** Empty or missing content: what is (not) here and, when there is one, the next step to take. */
export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: { href: string; label: string } }) {
  return (
    <div className="empty-state">
      <h3>{title}</h3>
      {hint ? <p>{hint}</p> : null}
      {action ? <Link prefetch={false} className="secondary empty-state-action" href={action.href}>{action.label}</Link> : null}
    </div>
  );
}
