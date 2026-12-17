import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { CanvasNode, NodeId } from '../domain/types';

export interface VirtualizedNodeInspectorProps {
  readonly nodes: readonly CanvasNode[];
  readonly selectedNodeId: NodeId | null;
  readonly onSelectAndFocus: (nodeId: NodeId) => void;
  readonly onClose: () => void;
}

const ROW_HEIGHT = 48;
const VIEWPORT_HEIGHT = 360;
const OVERSCAN = 5;

/**
 * Windowed virtualized list for >100 nodes with debounced search filtering
 * so input latency remains <16 ms and layout shift stays 0.
 */
export const VirtualizedNodeInspector: React.FC<VirtualizedNodeInspectorProps> = ({
  nodes,
  selectedNodeId,
  onSelectAndFocus,
  onClose,
}) => {
  const [rawQuery, setRawQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [scrollTop, setScrollTop] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(rawQuery.trim().toLowerCase());
    }, 90);
    return () => window.clearTimeout(timer);
  }, [rawQuery]);

  const filtered = useMemo(() => {
    if (!debouncedQuery) return nodes;
    return nodes.filter(
      (n) =>
        n.title.toLowerCase().includes(debouncedQuery) ||
        String(n.clusterId).toLowerCase().includes(debouncedQuery) ||
        n.tags.some((t) => t.toLowerCase().includes(debouncedQuery)),
    );
  }, [nodes, debouncedQuery]);

  const totalHeight = filtered.length * ROW_HEIGHT;
  const startIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const visibleCount = Math.ceil(VIEWPORT_HEIGHT / ROW_HEIGHT) + OVERSCAN * 2;
  const endIndex = Math.min(filtered.length, startIndex + visibleCount);
  const visibleSlice = filtered.slice(startIndex, endIndex);

  return (
    <aside className="mind-inspector-panel" aria-label="Virtualized node inspector">
      <div className="mind-panel-header">
        <h2>Nodes ({filtered.length})</h2>
        <button type="button" className="mind-icon-close" onClick={onClose} aria-label="Close inspector">
          ×
        </button>
      </div>

      <div className="mind-search-box">
        <input
          ref={inputRef}
          type="search"
          value={rawQuery}
          onChange={(e) => {
            setRawQuery(e.target.value);
            setScrollTop(0);
          }}
          placeholder="Filter nodes, clusters, tags..."
          aria-label="Filter canvas nodes"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="mind-empty-inline">
          No nodes match “{rawQuery}”.
          {rawQuery && (
            <button type="button" className="mind-link-btn" onClick={() => setRawQuery('')}>
              Clear filter
            </button>
          )}
        </div>
      ) : (
        <div
          className="mind-virtual-viewport"
          style={{ height: VIEWPORT_HEIGHT }}
          onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
          role="listbox"
          aria-label="Canvas node list"
        >
          <div style={{ height: totalHeight, position: 'relative' }}>
            {visibleSlice.map((node, i) => {
              const idx = startIndex + i;
              const isSelected = node.id === selectedNodeId;
              return (
                <button
                  key={node.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`mind-virtual-row ${isSelected ? 'selected' : ''}`}
                  style={{
                    position: 'absolute',
                    top: idx * ROW_HEIGHT,
                    height: ROW_HEIGHT,
                    left: 0,
                    right: 0,
                  }}
                  onClick={() => onSelectAndFocus(node.id)}
                >
                  <span className={`mind-kind-dot kind-${node.kind}`} />
                  <span className="mind-virtual-title">{node.title}</span>
                  <span className="mind-virtual-cluster">{String(node.clusterId)}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </aside>
  );
};
