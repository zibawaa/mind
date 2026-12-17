import type { CanvasNode, NodeId, Vec2 } from './types';

/**
 * Network Relevancy / Interest Grid
 *
 * Scoped strictly to network/sync relevancy filtering: determines which canvas nodes
 * are relevant to an agent or client viewport interest region so WebSocket/MCP sync
 * streams only transmit in-range updates. (Not used for physics or collision.)
 */

export interface InterestRegion {
  readonly center: Vec2;
  readonly halfWidth: number;
  readonly halfHeight: number;
}

export class NetworkInterestGrid {
  private readonly cellSize: number;
  private readonly cells = new Map<string, Set<NodeId>>();
  private readonly nodeCell = new Map<NodeId, string>();

  constructor(cellSize = 512) {
    if (!Number.isFinite(cellSize) || cellSize <= 0) {
      throw new RangeError('cellSize must be a positive finite number');
    }
    this.cellSize = cellSize;
  }

  private keyFor(x: number, y: number): string {
    const cx = Math.floor(x / this.cellSize);
    const cy = Math.floor(y / this.cellSize);
    return `${cx}:${cy}`;
  }

  upsert(node: Pick<CanvasNode, 'id' | 'position'>): void {
    const nextKey = this.keyFor(node.position.x, node.position.y);
    const prevKey = this.nodeCell.get(node.id);
    if (prevKey === nextKey) return;

    if (prevKey !== undefined) {
      const prevSet = this.cells.get(prevKey);
      if (prevSet) {
        prevSet.delete(node.id);
        if (prevSet.size === 0) {
          this.cells.delete(prevKey);
        }
      }
    }

    let bucket = this.cells.get(nextKey);
    if (!bucket) {
      bucket = new Set<NodeId>();
      this.cells.set(nextKey, bucket);
    }
    bucket.add(node.id);
    this.nodeCell.set(node.id, nextKey);
  }

  remove(nodeId: NodeId): void {
    const prevKey = this.nodeCell.get(nodeId);
    if (prevKey === undefined) return;
    const prevSet = this.cells.get(prevKey);
    if (prevSet) {
      prevSet.delete(nodeId);
      if (prevSet.size === 0) {
        this.cells.delete(prevKey);
      }
    }
    this.nodeCell.delete(nodeId);
  }

  rebuild(nodes: readonly Pick<CanvasNode, 'id' | 'position'>[]): void {
    this.cells.clear();
    this.nodeCell.clear();
    for (const node of nodes) {
      this.upsert(node);
    }
  }

  queryRelevantIds(region: InterestRegion): Set<NodeId> {
    const minCx = Math.floor((region.center.x - region.halfWidth) / this.cellSize);
    const maxCx = Math.floor((region.center.x + region.halfWidth) / this.cellSize);
    const minCy = Math.floor((region.center.y - region.halfHeight) / this.cellSize);
    const maxCy = Math.floor((region.center.y + region.halfHeight) / this.cellSize);

    const result = new Set<NodeId>();
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const bucket = this.cells.get(`${cx}:${cy}`);
        if (!bucket) continue;
        for (const id of bucket) {
          result.add(id);
        }
      }
    }
    return result;
  }

  get trackedCount(): number {
    return this.nodeCell.size;
  }
}
