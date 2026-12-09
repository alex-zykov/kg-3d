import type { SampleNode } from './data';
import { nodeTypes } from './data';

interface Linked {
  id: string;
  label: string;
  type: string;
}

interface Props {
  node: SampleNode | null;
  linked: Linked[];
  onSelectLinked: (id: string) => void;
  onClose: () => void;
}

export function Sidebar({ node, linked, onSelectLinked, onClose }: Props) {
  if (!node) return null;

  const typeLabel = nodeTypes[node.type as keyof typeof nodeTypes]?.label ?? node.type;

  return (
    <aside className="panel panel-right" aria-live="polite">
      <button type="button" className="close-btn" onClick={onClose} aria-label="Close">
        ×
      </button>
      <h1>Node</h1>
      <h2>{node.label}</h2>
      <span className="badge accent">{typeLabel}</span>

      <dl className="meta-block">
        <div className="meta-row">
          <dt>Id</dt>
          <dd>{node.id}</dd>
        </div>
        <div className="meta-row">
          <dt>Level</dt>
          <dd>{node.meta.level}</dd>
        </div>
        {node.meta.role ? (
          <div className="meta-row">
            <dt>Role</dt>
            <dd>{node.meta.role}</dd>
          </div>
        ) : null}
        {node.meta.description ? (
          <div className="meta-row">
            <dt>About</dt>
            <dd>{node.meta.description}</dd>
          </div>
        ) : null}
      </dl>

      <h1 style={{ marginTop: 18 }}>Linked</h1>
      {linked.length === 0 ? (
        <p className="muted">No neighbours.</p>
      ) : (
        <ul className="linked-list">
          {linked.map((n) => (
            <li key={n.id}>
              <button type="button" onClick={() => onSelectLinked(n.id)}>
                {n.label}
                <span className="muted"> · {n.type}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
