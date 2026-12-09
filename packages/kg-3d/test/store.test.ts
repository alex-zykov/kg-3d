import { describe, expect, it } from 'vitest';
import { GraphStore } from '../src/store';

describe('GraphStore', () => {
  it('sets data and builds adjacency', () => {
    const store = new GraphStore<{ kind: string }, { w: number }>();
    store.setData({
      nodes: [
        { id: 'a', type: 't', label: 'A', meta: { kind: 'x' } },
        { id: 'b', type: 't', label: 'B', meta: { kind: 'y' } },
      ],
      edges: [{ id: 'e1', source: 'a', target: 'b', type: 'link', meta: { w: 1 } }],
    });
    expect(store.getNodes()).toHaveLength(2);
    expect(store.getNeighbours('a')).toEqual(['b']);
    expect(store.getNodeEdgeIds('a')).toEqual(['e1']);
  });

  it('adds and removes nodes and edges', () => {
    const store = new GraphStore();
    store.setData({
      nodes: [{ id: 'a', type: 't', label: 'A', meta: {} }],
      edges: [],
    });
    store.addNodes([{ id: 'b', type: 't', label: 'B', meta: {} }]);
    store.addEdges([{ id: 'e1', source: 'a', target: 'b', type: 'link', meta: {} }]);
    expect(store.getEdges()).toHaveLength(1);
    store.removeNodes(['a']);
    expect(store.hasNode('a')).toBe(false);
    expect(store.hasEdge('e1')).toBe(false);
    expect(store.getNeighbours('b')).toEqual([]);
  });

  it('updates node fields', () => {
    const store = new GraphStore<{ level: number }>();
    store.setData({
      nodes: [{ id: 'a', type: 't', label: 'A', meta: { level: 0 } }],
      edges: [],
    });
    const updated = store.updateNode('a', { label: 'A2', meta: { level: 2 } });
    expect(updated?.label).toBe('A2');
    expect(updated?.meta.level).toBe(2);
  });
});
