import type { GraphEventHandler, GraphEventMap, GraphEventName } from './types';

export class EventBus<
  NodeMeta = Record<string, unknown>,
  EdgeMeta = Record<string, unknown>,
> {
  private listeners = new Map<
    GraphEventName,
    Set<GraphEventHandler<GraphEventName, NodeMeta, EdgeMeta>>
  >();

  on<E extends GraphEventName>(
    event: E,
    handler: GraphEventHandler<E, NodeMeta, EdgeMeta>,
  ): void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(handler as GraphEventHandler<GraphEventName, NodeMeta, EdgeMeta>);
  }

  off<E extends GraphEventName>(
    event: E,
    handler: GraphEventHandler<E, NodeMeta, EdgeMeta>,
  ): void {
    this.listeners.get(event)?.delete(
      handler as GraphEventHandler<GraphEventName, NodeMeta, EdgeMeta>,
    );
  }

  emit<E extends GraphEventName>(
    event: E,
    payload: GraphEventMap<NodeMeta, EdgeMeta>[E],
  ): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const handler of set) {
      (handler as GraphEventHandler<E, NodeMeta, EdgeMeta>)(payload);
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}
