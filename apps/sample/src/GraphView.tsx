import { useEffect, useRef } from 'react';
import { KnowledgeGraph, type CameraState } from 'kg-3d';
import {
  createSampleGraph,
  edgeTypes,
  nodeTypes,
  type NodeMeta,
  type EdgeMeta,
  type SampleNode,
} from './data';

const CAMERA_KEY = 'kg-3d-sample-camera';

interface Props {
  enabledLevels: Set<number>;
  selectedId: string | null;
  onSelect: (node: SampleNode | null) => void;
  focusRequest: { id: string; nonce: number } | null;
  onReady?: (graph: KnowledgeGraph<NodeMeta, EdgeMeta> | null) => void;
}

function loadCamera(): CameraState | null {
  try {
    const raw = localStorage.getItem(CAMERA_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as CameraState;
  } catch {
    return null;
  }
}

export function GraphView({
  enabledLevels,
  selectedId,
  onSelect,
  focusRequest,
  onReady,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const graphRef = useRef<KnowledgeGraph<NodeMeta, EdgeMeta> | null>(null);
  const nodeIdsRef = useRef<string[]>([]);
  const levelsRef = useRef(enabledLevels);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onSelectRef = useRef(onSelect);
  const onReadyRef = useRef(onReady);
  onSelectRef.current = onSelect;
  onReadyRef.current = onReady;
  levelsRef.current = enabledLevels;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const data = createSampleGraph();
    nodeIdsRef.current = data.nodes.map((n) => n.id);
    const graph = new KnowledgeGraph<NodeMeta, EdgeMeta>(host, {
      nodeTypes,
      edgeTypes,
      seed: 42,
      ticks: 280,
      background: 0x070707,
      fog: { color: 0x070707, near: 80, far: 220 },
      highlightColor: 0xc8102e,
      dimOpacity: 0.12,
      labelColor: 0xb0b0b0,
      labelSize: 0.85,
      sphereSegments: 16,
      levels: {
        enabled: true,
        thickness: 2.5,
        gap: 4,
        showShells: true,
        shellOpacity: 0.05,
        labels: ['Core', 'People', 'Projects', 'Skills'],
      },
    });

    graph.setData(data);

    const saved = loadCamera();
    if (saved) {
      graph.setCameraState(saved);
    }

    const onCamera = ({ state }: { state: CameraState }) => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        localStorage.setItem(CAMERA_KEY, JSON.stringify(state));
      }, 250);
    };

    const onNodeClick = ({ node }: { node: SampleNode }) => {
      onSelectRef.current(node);
    };

    const onBackground = () => {
      onSelectRef.current(null);
    };

    graph.on('cameraChange', onCamera);
    graph.on('nodeClick', onNodeClick);
    graph.on('backgroundClick', onBackground);

    // Initial visibility from current levels
    graph.setVisible((node) => levelsRef.current.has(node.meta.level));

    graphRef.current = graph;
    onReadyRef.current?.(graph);

    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      graph.off('cameraChange', onCamera);
      graph.off('nodeClick', onNodeClick);
      graph.off('backgroundClick', onBackground);
      onReadyRef.current?.(null);
      graph.destroy();
      graphRef.current = null;
    };
  }, []);

  useEffect(() => {
    const graph = graphRef.current;
    if (!graph) return;
    graph.setVisible((node) => enabledLevels.has(node.meta.level));
  }, [enabledLevels]);

  useEffect(() => {
    const graph = graphRef.current;
    if (!graph) return;

    if (!selectedId) {
      graph.clearHighlight();
      return;
    }

    const neighbours = graph.getNeighbours(selectedId);
    const focusSet = new Set([selectedId, ...neighbours]);
    const dimIds = nodeIdsRef.current.filter((id) => !focusSet.has(id));

    graph.highlight([...focusSet]);
    graph.dim(dimIds);
    graph.focus(selectedId);
  }, [selectedId]);

  useEffect(() => {
    if (!focusRequest) return;
    const graph = graphRef.current;
    if (!graph) return;
    const node = graph.getNode(focusRequest.id);
    if (node) onSelectRef.current(node);
  }, [focusRequest]);

  return <div className="graph-host" ref={hostRef} />;
}
