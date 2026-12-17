import type {
  AnchoredComment,
  BoardDocument,
  CanvasEdge,
  CanvasNode,
  CommentId,
  EdgeId,
  FreehandStroke,
  HiveMemoryFact,
  HivePhase,
  HivePulse,
  HiveState,
  HiveTask,
  HiveVote,
  NodeId,
  ReviewDeliveryStatus,
  ReviewLifecycleStatus,
  StrokeId,
  Vec2,
} from './types';
import { asTimestampMs, createDefaultHiveState } from './types';

export interface HistoryState {
  readonly past: readonly BoardDocument[];
  readonly present: BoardDocument;
  readonly future: readonly BoardDocument[];
}

export type BoardAction =
  | { readonly type: 'LOAD_BOARD'; readonly board: BoardDocument }
  | { readonly type: 'UPSERT_NODE'; readonly node: CanvasNode; readonly recordHistory?: boolean }
  | { readonly type: 'MOVE_NODE'; readonly nodeId: NodeId; readonly position: Vec2; readonly recordHistory?: boolean }
  | { readonly type: 'MOVE_NODES_DELTA'; readonly moves: ReadonlyArray<{ readonly nodeId: NodeId; readonly position: Vec2 }>; readonly recordHistory?: boolean }
  | { readonly type: 'DELETE_NODES'; readonly nodeIds: readonly NodeId[] }
  | { readonly type: 'RESIZE_NODE'; readonly nodeId: NodeId; readonly width: number; readonly height: number; readonly recordHistory?: boolean }
  | { readonly type: 'DELETE_NODE'; readonly nodeId: NodeId }
  | { readonly type: 'UPSERT_EDGE'; readonly edge: CanvasEdge }
  | { readonly type: 'DELETE_EDGE'; readonly edgeId: EdgeId }
  | { readonly type: 'ADD_STROKE'; readonly stroke: FreehandStroke }
  | { readonly type: 'DELETE_STROKE'; readonly strokeId: StrokeId }
  | { readonly type: 'ADD_COMMENT'; readonly comment: AnchoredComment }
  | { readonly type: 'TOGGLE_RESOLVE_COMMENT'; readonly commentId: CommentId }
  | { readonly type: 'UPDATE_COMMENT_DELIVERY'; readonly commentId: CommentId; readonly status: ReviewDeliveryStatus }
  | { readonly type: 'SET_NODE_REVIEW_STATUS'; readonly nodeId: NodeId; readonly status: ReviewLifecycleStatus }
  | { readonly type: 'ANSWER_QUESTION'; readonly nodeId: NodeId; readonly selectedOption?: string; readonly customAnswer?: string }
  | { readonly type: 'SET_HIVE_STATE'; readonly hive: HiveState }
  | { readonly type: 'UPDATE_HIVE_DIRECTIVE'; readonly goal?: string; readonly phase?: HivePhase }
  | { readonly type: 'UPSERT_HIVE_MEMORY'; readonly fact: HiveMemoryFact }
  | { readonly type: 'REMOVE_HIVE_MEMORY'; readonly factId: string }
  | { readonly type: 'UPSERT_HIVE_TASK'; readonly task: HiveTask }
  | { readonly type: 'ADD_HIVE_PULSE'; readonly pulse: HivePulse }
  | { readonly type: 'CAST_HIVE_VOTE'; readonly vote: HiveVote }
  | { readonly type: 'UNDO' }
  | { readonly type: 'REDO' }
  | { readonly type: 'CLEAR_BOARD' };

const MAX_HISTORY = 64;

function pushHistory(state: HistoryState, nextPresent: BoardDocument, record = true): HistoryState {
  if (!record) {
    return { ...state, present: nextPresent };
  }
  const past =
    state.past.length >= MAX_HISTORY
      ? [...state.past.slice(state.past.length - MAX_HISTORY + 1), state.present]
      : [...state.past, state.present];
  return {
    past,
    present: nextPresent,
    future: [],
  };
}

export function createInitialHistory(board: BoardDocument): HistoryState {
  return {
    past: [],
    present: {
      ...board,
      strokes: board.strokes ?? [],
      hive: board.hive ?? createDefaultHiveState(board.name),
    },
    future: [],
  };
}

export function boardReducer(state: HistoryState, action: BoardAction): HistoryState {
  const ensureHive = (doc: BoardDocument): HiveState => doc.hive ?? createDefaultHiveState(doc.name);

  switch (action.type) {
    case 'LOAD_BOARD':
      return {
        past: [],
        present: {
          ...action.board,
          strokes: action.board.strokes ?? [],
          hive: action.board.hive ?? createDefaultHiveState(action.board.name),
        },
        future: [],
      };

    case 'UPSERT_NODE': {
      const idx = state.present.nodes.findIndex((n) => n.id === action.node.id);
      const nextNodes =
        idx === -1
          ? [...state.present.nodes, action.node]
          : state.present.nodes.map((n, i) => (i === idx ? action.node : n));
      return pushHistory(
        state,
        { ...state.present, nodes: nextNodes },
        action.recordHistory ?? true,
      );
    }

    case 'MOVE_NODE': {
      const target = state.present.nodes.find((n) => n.id === action.nodeId);
      if (!target) return state;
      if (target.position.x === action.position.x && target.position.y === action.position.y) {
        return state;
      }
      const nextNodes = state.present.nodes.map((n) =>
        n.id === action.nodeId
          ? { ...n, position: action.position, updatedAt: asTimestampMs(Date.now()) }
          : n,
      );
      return pushHistory(
        state,
        { ...state.present, nodes: nextNodes },
        action.recordHistory ?? false,
      );
    }

    case 'MOVE_NODES_DELTA': {
      if (action.moves.length === 0) return state;
      const byId = new Map(action.moves.map((m) => [m.nodeId, m.position]));
      const now = asTimestampMs(Date.now());
      const nextNodes = state.present.nodes.map((n) => {
        const pos = byId.get(n.id);
        return pos ? { ...n, position: pos, updatedAt: now } : n;
      });
      return pushHistory(
        state,
        { ...state.present, nodes: nextNodes },
        action.recordHistory ?? false,
      );
    }

    case 'DELETE_NODES': {
      const removeSet = new Set(action.nodeIds);
      if (removeSet.size === 0) return state;
      const nextNodes = state.present.nodes.filter((n) => !removeSet.has(n.id));
      if (nextNodes.length === state.present.nodes.length) return state;
      const nextEdges = state.present.edges.filter(
        (e) => !removeSet.has(e.source) && !removeSet.has(e.target),
      );
      const nextComments = state.present.comments.filter((c) => !removeSet.has(c.nodeId));
      return pushHistory(state, {
        ...state.present,
        nodes: nextNodes,
        edges: nextEdges,
        comments: nextComments,
      });
    }

    case 'RESIZE_NODE': {
      const nextNodes = state.present.nodes.map((n) => {
        if (n.id !== action.nodeId) return n;
        const w = Math.max(80, Math.min(2000, Math.round(action.width)));
        const h = Math.max(56, Math.min(1600, Math.round(action.height)));
        return { ...n, width: w, height: h, updatedAt: asTimestampMs(Date.now()) };
      });
      return pushHistory(
        state,
        { ...state.present, nodes: nextNodes },
        action.recordHistory ?? true,
      );
    }

    case 'DELETE_NODE': {
      const nextNodes = state.present.nodes.filter((n) => n.id !== action.nodeId);
      if (nextNodes.length === state.present.nodes.length) return state;
      const nextEdges = state.present.edges.filter(
        (e) => e.source !== action.nodeId && e.target !== action.nodeId,
      );
      const nextComments = state.present.comments.filter((c) => c.nodeId !== action.nodeId);
      return pushHistory(state, {
        ...state.present,
        nodes: nextNodes,
        edges: nextEdges,
        comments: nextComments,
      });
    }

    case 'UPSERT_EDGE': {
      if (action.edge.source === action.edge.target) return state;
      const hasSource = state.present.nodes.some((n) => n.id === action.edge.source);
      const hasTarget = state.present.nodes.some((n) => n.id === action.edge.target);
      if (!hasSource || !hasTarget) return state;

      const idx = state.present.edges.findIndex((e) => e.id === action.edge.id);
      const nextEdges =
        idx === -1
          ? [...state.present.edges, action.edge]
          : state.present.edges.map((e, i) => (i === idx ? action.edge : e));
      return pushHistory(state, { ...state.present, edges: nextEdges });
    }

    case 'DELETE_EDGE': {
      const nextEdges = state.present.edges.filter((e) => e.id !== action.edgeId);
      if (nextEdges.length === state.present.edges.length) return state;
      return pushHistory(state, { ...state.present, edges: nextEdges });
    }

    case 'ADD_STROKE': {
      const prev = state.present.strokes ?? [];
      if (prev.some((s) => s.id === action.stroke.id)) return state;
      return pushHistory(state, {
        ...state.present,
        strokes: [...prev, action.stroke],
      });
    }

    case 'DELETE_STROKE': {
      const prev = state.present.strokes ?? [];
      const next = prev.filter((s) => s.id !== action.strokeId);
      if (next.length === prev.length) return state;
      return pushHistory(state, { ...state.present, strokes: next });
    }

    case 'ADD_COMMENT': {
      const hasNode = state.present.nodes.some((n) => n.id === action.comment.nodeId);
      if (!hasNode) return state;
      const exists = state.present.comments.some((c) => c.id === action.comment.id);
      if (exists) return state;
      return pushHistory(state, {
        ...state.present,
        comments: [...state.present.comments, action.comment],
      });
    }

    case 'TOGGLE_RESOLVE_COMMENT': {
      const nextComments = state.present.comments.map((c) =>
        c.id === action.commentId ? { ...c, resolved: !c.resolved } : c,
      );
      return pushHistory(state, { ...state.present, comments: nextComments });
    }

    case 'UPDATE_COMMENT_DELIVERY': {
      const nextComments = state.present.comments.map((c) =>
        c.id === action.commentId ? { ...c, deliveryStatus: action.status } : c,
      );
      return {
        ...state,
        present: { ...state.present, comments: nextComments },
      };
    }

    case 'SET_NODE_REVIEW_STATUS': {
      const nextNodes = state.present.nodes.map((n) => {
        if (n.id !== action.nodeId) return n;
        if (
          n.kind === 'mockup_artifact' ||
          n.kind === 'image_artifact' ||
          n.kind === 'model_3d' ||
          n.kind === 'question_card'
        ) {
          return { ...n, reviewStatus: action.status, updatedAt: asTimestampMs(Date.now()) };
        }
        return n;
      });
      return pushHistory(state, { ...state.present, nodes: nextNodes });
    }

    case 'ANSWER_QUESTION': {
      const nextNodes = state.present.nodes.map((n) => {
        if (n.id !== action.nodeId || n.kind !== 'question_card') return n;
        return {
          ...n,
          selectedOption: action.selectedOption ?? n.selectedOption,
          customAnswer: action.customAnswer ?? n.customAnswer,
          reviewStatus: 'approved' as const,
          updatedAt: asTimestampMs(Date.now()),
        };
      });
      return pushHistory(state, { ...state.present, nodes: nextNodes });
    }

    case 'SET_HIVE_STATE': {
      return {
        ...state,
        present: { ...state.present, hive: action.hive },
      };
    }

    case 'UPDATE_HIVE_DIRECTIVE': {
      const cur = ensureHive(state.present);
      return {
        ...state,
        present: {
          ...state.present,
          hive: {
            ...cur,
            goal: action.goal !== undefined ? action.goal : cur.goal,
            phase: action.phase !== undefined ? action.phase : cur.phase,
          },
        },
      };
    }

    case 'UPSERT_HIVE_MEMORY': {
      const cur = ensureHive(state.present);
      const exists = cur.memory.some((m) => m.id === action.fact.id);
      const memory = exists
        ? cur.memory.map((m) => (m.id === action.fact.id ? action.fact : m))
        : [action.fact, ...cur.memory].slice(0, 48);
      return {
        ...state,
        present: { ...state.present, hive: { ...cur, memory } },
      };
    }

    case 'REMOVE_HIVE_MEMORY': {
      const cur = ensureHive(state.present);
      return {
        ...state,
        present: {
          ...state.present,
          hive: { ...cur, memory: cur.memory.filter((m) => m.id !== action.factId) },
        },
      };
    }

    case 'UPSERT_HIVE_TASK': {
      const cur = ensureHive(state.present);
      const exists = cur.tasks.some((t) => t.id === action.task.id);
      const tasks = exists
        ? cur.tasks.map((t) => (t.id === action.task.id ? action.task : t))
        : [...cur.tasks, action.task].slice(-64);
      return {
        ...state,
        present: { ...state.present, hive: { ...cur, tasks } },
      };
    }

    case 'ADD_HIVE_PULSE': {
      const cur = ensureHive(state.present);
      if (cur.pulses.some((p) => p.id === action.pulse.id)) return state;
      const pulses = [action.pulse, ...cur.pulses].slice(0, 60);
      return {
        ...state,
        present: { ...state.present, hive: { ...cur, pulses } },
      };
    }

    case 'CAST_HIVE_VOTE': {
      const cur = ensureHive(state.present);
      const idx = cur.votes.findIndex(
        (v) => v.nodeId === action.vote.nodeId && v.voterId === action.vote.voterId,
      );
      const votes =
        idx === -1
          ? [...cur.votes, action.vote]
          : cur.votes.map((v, i) => (i === idx ? action.vote : v));
      return {
        ...state,
        present: { ...state.present, hive: { ...cur, votes } },
      };
    }

    case 'UNDO': {
      const previous = state.past[state.past.length - 1];
      if (!previous) return state;
      return {
        past: state.past.slice(0, -1),
        present: previous,
        future: [state.present, ...state.future],
      };
    }

    case 'REDO': {
      const next = state.future[0];
      if (!next) return state;
      return {
        past: [...state.past, state.present],
        present: next,
        future: state.future.slice(1),
      };
    }

    case 'CLEAR_BOARD': {
      return pushHistory(state, {
        ...state.present,
        nodes: [],
        edges: [],
        comments: [],
        strokes: [],
      });
    }
  }
}
