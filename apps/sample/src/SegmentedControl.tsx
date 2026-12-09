import { LEVELS } from './data';

interface Props {
  enabled: Set<number>;
  onToggle: (level: number) => void;
}

export function SegmentedControl({ enabled, onToggle }: Props) {
  return (
    <div
      className="segmented"
      role="group"
      aria-label="Level visibility"
    >
      {LEVELS.map(({ level, label, color }) => {
        const active = enabled.has(level);
        const locked = active && enabled.size === 1;
        return (
          <button
            key={level}
            type="button"
            className={active ? 'segment active' : 'segment'}
            aria-pressed={active}
            disabled={locked}
            title={locked ? 'At least one level must stay on' : label}
            onClick={() => onToggle(level)}
          >
            <span
              className="segment-dot"
              style={{ background: color }}
              aria-hidden
            />
            <span className="segment-label">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
