import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  isBoardVisibleNode,
  type AgentPresence,
  type BoardSummary,
  type CanvasNode,
  type MindViewMode,
  type NodeId,
} from '../domain/types';

export interface CommandPaletteAction {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly tag: string;
  readonly onRun: () => void;
}

export interface CommandPaletteProps {
  readonly nodes: readonly CanvasNode[];
  readonly agents: readonly AgentPresence[];
  readonly boards: readonly BoardSummary[];
  readonly activeBoardId: string;
  readonly viewMode: MindViewMode;
  readonly onJumpToNode: (nodeId: NodeId) => void;
  readonly onFollowAgent: (agent: AgentPresence) => void;
  readonly onSwitchBoard: (boardId: string, name?: string) => void;
  readonly onToggleViewMode: () => void;
  readonly onToggleHiveCortex?: () => void;
  readonly onToggleHiveSimulation?: () => void;
  readonly onInsertMockup: () => void;
  readonly onInsert3DModel: () => void;
  readonly onInsertProbe: () => void;
  readonly onInsertLiveEmbed: () => void;
  readonly onExportSpec: () => void;
  readonly onExportTasks: () => void;
  readonly onExportSvg: () => void;
  readonly onExportJson: () => void;
  readonly onClose: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  nodes,
  agents,
  boards,
  activeBoardId,
  viewMode,
  onJumpToNode,
  onFollowAgent,
  onSwitchBoard,
  onToggleViewMode,
  onToggleHiveCortex,
  onToggleHiveSimulation,
  onInsertMockup,
  onInsert3DModel,
  onInsertProbe,
  onInsertLiveEmbed,
  onExportSpec,
  onExportTasks,
  onExportSvg,
  onExportJson,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const allActions = useMemo<readonly CommandPaletteAction[]>(() => {
    const out: CommandPaletteAction[] = [
      ...(onToggleHiveCortex
        ? [
            {
              id: 'cmd-hive-cortex',
              title: 'Open / Toggle Hive Mind Cortex',
              subtitle: 'Broadcast collective directive, manage swarm tasks & shared axioms',
              tag: 'Hive',
              onRun: () => {
                onToggleHiveCortex();
                onClose();
              },
            },
          ]
        : []),
      ...(onToggleHiveSimulation
        ? [
            {
              id: 'cmd-hive-sim',
              title: 'Toggle Live 4-LLM Hive Mind Simulation',
              subtitle: 'Watch Claude, ChatGPT, Gemini & DeepSeek fire live synaptic beams',
              tag: 'Hive',
              onRun: () => {
                onToggleHiveSimulation();
                onClose();
              },
            },
          ]
        : []),
      {
        id: 'cmd-toggle-view',
        title: viewMode === 'board' ? 'Switch to Orbit 3D Constellation' : 'Switch to Infinite Miro Board',
        subtitle: 'Shortcut: B',
        tag: 'View',
        onRun: () => {
          onToggleViewMode();
          onClose();
        },
      },
      {
        id: 'cmd-export-spec',
        title: 'Export Executable SPEC.md',
        subtitle: 'Compile stickies, decisions, flows & review pins into a tight agent spec',
        tag: 'Export',
        onRun: () => {
          onExportSpec();
          onClose();
        },
      },
      {
        id: 'cmd-export-tasks',
        title: 'Export TASKS.json',
        subtitle: 'Download structured build & review checklist JSON',
        tag: 'Export',
        onRun: () => {
          onExportTasks();
          onClose();
        },
      },
      {
        id: 'cmd-export-svg',
        title: 'Export Board as Vector SVG',
        subtitle: 'Download crisp standalone .svg snapshot of this board',
        tag: 'Export',
        onRun: () => {
          onExportSvg();
          onClose();
        },
      },
      {
        id: 'cmd-export-json',
        title: 'Export Full Board JSON Backup',
        subtitle: 'Download portable local-first Mind document',
        tag: 'Export',
        onRun: () => {
          onExportJson();
          onClose();
        },
      },
      {
        id: 'cmd-insert-mockup',
        title: 'Insert Live UI Mockup',
        subtitle: 'Sandboxed HTML/CSS mockup card with spatial pins & review gate',
        tag: 'Insert',
        onRun: () => {
          onInsertMockup();
          onClose();
        },
      },
      {
        id: 'cmd-insert-3d',
        title: 'Insert Interactive 3D Model',
        subtitle: '360° turntable viewer supporting OBJ & GLB meshes + 3D surface pins',
        tag: 'Insert',
        onRun: () => {
          onInsert3DModel();
          onClose();
        },
      },
      {
        id: 'cmd-insert-probe',
        title: 'Insert AI Brain-Dive Question',
        subtitle: 'Multiple-choice + custom vision probe card',
        tag: 'Insert',
        onRun: () => {
          onInsertProbe();
          onClose();
        },
      },
      {
        id: 'cmd-insert-embed',
        title: 'Insert Live Localhost App Card',
        subtitle: 'Mount a local dev server preview (strictly localhost / 127.0.0.1)',
        tag: 'Insert',
        onRun: () => {
          onInsertLiveEmbed();
          onClose();
        },
      },
    ];

    for (const b of boards) {
      if (b.boardId === activeBoardId) continue;
      out.push({
        id: `board-${b.boardId}`,
        title: `Switch Board → ${b.name}`,
        subtitle: `${b.nodeCount} items · ${b.boardId}`,
        tag: 'Board',
        onRun: () => {
          onSwitchBoard(b.boardId, b.name);
          onClose();
        },
      });
    }

    for (const a of agents) {
      out.push({
        id: `agent-${a.id}`,
        title: `Jump to ${a.name}`,
        subtitle: `${a.provider} · ${a.action}`,
        tag: 'Agent',
        onRun: () => {
          onFollowAgent(a);
          onClose();
        },
      });
    }

    for (const n of nodes.filter(isBoardVisibleNode)) {
      const sub =
        n.kind === 'sticky_note' || n.kind === 'shape'
          ? n.body
          : n.kind === 'question_card'
            ? n.prompt
            : n.kind === 'live_embed'
              ? n.embedUrl
              : n.kind.replace('_', ' ');
      out.push({
        id: `node-${n.id}`,
        title: n.title,
        subtitle: sub.slice(0, 72),
        tag: n.kind === 'frame' ? 'Frame' : 'Node',
        onRun: () => {
          onJumpToNode(n.id);
          onClose();
        },
      });
    }

    return out;
  }, [
    activeBoardId,
    agents,
    boards,
    nodes,
    onClose,
    onExportJson,
    onExportSpec,
    onExportSvg,
    onExportTasks,
    onFollowAgent,
    onInsert3DModel,
    onInsertLiveEmbed,
    onInsertMockup,
    onInsertProbe,
    onJumpToNode,
    onSwitchBoard,
    onToggleHiveCortex,
    onToggleHiveSimulation,
    onToggleViewMode,
    viewMode,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allActions.slice(0, 18);
    const terms = q.split(/\s+/).filter(Boolean);
    return allActions
      .filter((item) => {
        const hay = `${item.title} ${item.subtitle} ${item.tag}`.toLowerCase();
        return terms.every((t) => hay.includes(t));
      })
      .slice(0, 18);
  }, [allActions, query]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => Math.min(Math.max(0, filtered.length - 1), i + 1));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      filtered[activeIdx]?.onRun();
    }
  };

  return (
    <div
      className="mind-cmd-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Mind Command Palette"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="mind-cmd-palette">
        <div className="mind-cmd-input-wrap">
          <input
            ref={inputRef}
            type="text"
            className="mind-cmd-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Jump to node, agent, board, insert card, or export SPEC.md..."
            aria-label="Search Mind commands and board items"
          />
          <span className="mind-cmd-kbd">ESC</span>
        </div>

        <div className="mind-cmd-list" role="listbox" aria-label="Command results">
          {filtered.length === 0 ? (
            <div className="mind-empty-inline">No matching commands or nodes for “{query}”.</div>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={idx === activeIdx}
                className={`mind-cmd-item ${idx === activeIdx ? 'active' : ''}`}
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => item.onRun()}
              >
                <span className="mind-cmd-item-main">
                  <span className="mind-cmd-item-title">{item.title}</span>
                  <span className="mind-cmd-item-sub">{item.subtitle}</span>
                </span>
                <span className="mind-cmd-item-tag">{item.tag}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
