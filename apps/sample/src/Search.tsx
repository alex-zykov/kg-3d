import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { LEVELS, nodeTypes, type SampleNode } from './data';

interface Props {
  nodes: SampleNode[];
  onSelect: (node: SampleNode) => void;
}

interface Hit {
  node: SampleNode;
  levelName: string;
  color: string;
  typeLabel: string;
}

export function Search({ nodes, onSelect }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState('');
  const [listOpen, setListOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const hits = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [] as Hit[];
    const out: Hit[] = [];
    for (const node of nodes) {
      const typeLabel =
        nodeTypes[node.type as keyof typeof nodeTypes]?.label ?? node.type;
      if (
        node.label.toLowerCase().includes(q) ||
        typeLabel.toLowerCase().includes(q)
      ) {
        const levelMeta = LEVELS[node.meta.level]!;
        out.push({
          node,
          levelName: levelMeta.label,
          color: levelMeta.color,
          typeLabel,
        });
        if (out.length >= 8) break;
      }
    }
    return out;
  }, [nodes, query]);

  useEffect(() => {
    setActive(0);
    setListOpen(query.trim().length > 0);
  }, [query]);

  useEffect(() => {
    if (!expanded) return;
    inputRef.current?.focus();
  }, [expanded]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) {
        setListOpen(false);
        if (!query.trim()) setExpanded(false);
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [query]);

  const collapse = useCallback(() => {
    setQuery('');
    setListOpen(false);
    setExpanded(false);
  }, []);

  const pick = useCallback(
    (node: SampleNode) => {
      onSelect(node);
      collapse();
    },
    [onSelect, collapse],
  );

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      collapse();
      return;
    }
    if (!listOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && hits.length) {
      setListOpen(true);
      return;
    }
    if (!hits.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => (i + 1) % hits.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => (i - 1 + hits.length) % hits.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const hit = hits[active];
      if (hit) pick(hit.node);
    }
  };

  const showDropdown = listOpen && query.trim().length > 0;

  return (
    <div
      className={expanded ? 'search search-expanded' : 'search'}
      ref={rootRef}
    >
      <button
        type="button"
        className="search-toggle"
        aria-label={expanded ? 'Close search' : 'Search nodes'}
        aria-expanded={expanded}
        onClick={() => {
          if (expanded && !query.trim()) collapse();
          else setExpanded(true);
        }}
      >
        <svg
          className="search-icon"
          viewBox="0 0 24 24"
          width="18"
          height="18"
          aria-hidden
        >
          <circle
            cx="10.5"
            cy="10.5"
            r="6.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
          />
          <path
            d="M15.5 15.5 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
        </svg>
      </button>

      {expanded ? (
        <>
          <label className="search-label" htmlFor={`${listId}-input`}>
            Search
          </label>
          <input
            ref={inputRef}
            id={`${listId}-input`}
            type="search"
            className="search-input"
            placeholder="Search nodes"
            value={query}
            autoComplete="off"
            role="combobox"
            aria-expanded={showDropdown}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={
              showDropdown && hits[active] ? `${listId}-opt-${active}` : undefined
            }
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => {
              if (query.trim()) setListOpen(true);
            }}
            onKeyDown={onKeyDown}
          />
        </>
      ) : null}

      {expanded && showDropdown ? (
        <ul className="search-results" id={listId} role="listbox">
          {hits.length === 0 ? (
            <li className="search-empty" role="option" aria-selected={false}>
              No matches
            </li>
          ) : (
            hits.map((hit, i) => (
              <li key={hit.node.id} role="presentation">
                <button
                  type="button"
                  id={`${listId}-opt-${i}`}
                  role="option"
                  aria-selected={i === active}
                  className={i === active ? 'search-hit active' : 'search-hit'}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(hit.node)}
                >
                  <span
                    className="segment-dot"
                    style={{ background: hit.color }}
                    aria-hidden
                  />
                  <span className="search-hit-text">
                    <span className="search-hit-label">{hit.node.label}</span>
                    <span className="muted"> · {hit.levelName}</span>
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}
