import { useCallback, useMemo, useState } from 'react';
import type { KnowledgeGraph } from 'kg-3d';
import { GraphView } from './GraphView';
import { NavigationGizmo } from './NavigationGizmo';
import { Search } from './Search';
import { SegmentedControl } from './SegmentedControl';
import { Sidebar } from './Sidebar';
import {
  createSampleGraph,
  type EdgeMeta,
  type NodeMeta,
  type SampleNode,
} from './data';

export function App() {
  const [enabledLevels, setEnabledLevels] = useState(() => new Set([0, 1, 2, 3]));
  const [selected, setSelected] = useState<SampleNode | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ id: string; nonce: number } | null>(
    null,
  );
  const [graph, setGraph] = useState<KnowledgeGraph<NodeMeta, EdgeMeta> | null>(null);

  const graphData = useMemo(() => createSampleGraph(), []);

  const linked = useMemo(() => {
    if (!selected) return [];
    const neighbourIds = new Set<string>();
    for (const edge of graphData.edges) {
      if (edge.source === selected.id) neighbourIds.add(edge.target);
      if (edge.target === selected.id) neighbourIds.add(edge.source);
    }
    return graphData.nodes
      .filter((n) => neighbourIds.has(n.id))
      .map((n) => ({ id: n.id, label: n.label, type: n.type }));
  }, [selected, graphData]);

  const onToggleLevel = useCallback((level: number) => {
    setEnabledLevels((prev) => {
      const next = new Set(prev);
      if (next.has(level)) {
        if (next.size <= 1) return prev;
        next.delete(level);
      } else {
        next.add(level);
      }
      return next;
    });
  }, []);

  const selectNode = useCallback((node: SampleNode | null) => {
    if (node) {
      setEnabledLevels((prev) => {
        if (prev.has(node.meta.level)) return prev;
        const next = new Set(prev);
        next.add(node.meta.level);
        return next;
      });
    }
    setSelected(node);
  }, []);

  const onSelectLinked = useCallback(
    (id: string) => {
      const node = graphData.nodes.find((n) => n.id === id);
      if (node) selectNode(node);
      setFocusRequest({ id, nonce: Date.now() });
    },
    [graphData.nodes, selectNode],
  );

  const onSearchSelect = useCallback(
    (node: SampleNode) => {
      selectNode(node);
      setFocusRequest({ id: node.id, nonce: Date.now() });
    },
    [selectNode],
  );

  return (
    <div className="app">
      <GraphView
        enabledLevels={enabledLevels}
        selectedId={selected?.id ?? null}
        onSelect={selectNode}
        focusRequest={focusRequest}
        onReady={setGraph}
      />
      <header className="top-bar">
        <div className="top-bar-side top-bar-search">
          <Search nodes={graphData.nodes} onSelect={onSearchSelect} />
        </div>
        <div className="top-bar-center">
          <SegmentedControl enabled={enabledLevels} onToggle={onToggleLevel} />
        </div>
        <div className="top-bar-side" aria-hidden />
      </header>
      <NavigationGizmo graph={graph} />
      <Sidebar
        node={selected}
        linked={linked}
        onSelectLinked={onSelectLinked}
        onClose={() => setSelected(null)}
      />
    </div>
  );
}
