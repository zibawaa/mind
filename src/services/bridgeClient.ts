import {
  BridgeInboundMessageSchema,
  parseBoardDocument,
  toDomainAgentPresence,
  toDomainComment,
  toDomainEdge,
  toDomainHiveState,
  toDomainNode,
  toDomainStroke,
} from '../domain/schemas';
import type {
  AgentPresence,
  AnchoredComment,
  BoardDocument,
  BoardSummary,
  CanvasEdge,
  CanvasNode,
  CommentId,
  EdgeId,
  FreehandStroke,
  HiveState,
  NodeId,
  ReviewLifecycleStatus,
  ReviewSubmissionPayload,
  TransportState,
} from '../domain/types';
import { asCommentId, asNodeId } from '../domain/types';

export interface BridgeCallbacks {
  readonly onTransportChange: (state: TransportState) => void;
  readonly onBoardSnapshot: (board: BoardDocument) => void;
  readonly onNodeUpserted: (node: CanvasNode) => void;
  readonly onNodeDeleted: (nodeId: NodeId) => void;
  readonly onEdgeUpserted: (edge: CanvasEdge) => void;
  readonly onStrokeAdded?: (stroke: FreehandStroke) => void;
  readonly onCommentAdded: (comment: AnchoredComment) => void;
  readonly onCommentAck: (commentId: CommentId, status: 'delivered' | 'failed') => void;
  readonly onReviewStatusChanged: (nodeId: NodeId, status: ReviewLifecycleStatus) => void;
  readonly onAgentPresence?: (agents: readonly AgentPresence[]) => void;
  readonly onBoardsList?: (boards: readonly BoardSummary[], activeBoardId: string) => void;
  readonly onHiveUpdated?: (hive: HiveState) => void;
}

const STORAGE_PREFIX = 'mind_local_board_v6_';

export function saveBoardLocal(board: BoardDocument): { ok: true } | { ok: false; error: string } {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${board.boardId}`, JSON.stringify(board));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to write local storage' };
  }
}

export function loadBoardLocal(boardId = 'mind-default-board'):
  | { status: 'missing' }
  | { status: 'ok'; board: BoardDocument }
  | { status: 'error'; error: string } {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${boardId}`);
    if (!raw) return { status: 'missing' };
    const parsed = parseBoardDocument(JSON.parse(raw));
    if (!parsed.ok) {
      return { status: 'error', error: parsed.error };
    }
    return { status: 'ok', board: parsed.value };
  } catch (err) {
    return { status: 'error', error: err instanceof Error ? err.message : 'Corrupt local board data' };
  }
}

async function fetchLocalSessionToken(): Promise<string> {
  if (typeof fetch === 'undefined') return '';
  try {
    const res = await fetch('/__mind_session_token', { cache: 'no-store' });
    if (!res.ok) return '';
    const data = (await res.json()) as { token?: string };
    return typeof data.token === 'string' ? data.token : '';
  } catch {
    return '';
  }
}

export class LocalBridgeClient {
  private ws: WebSocket | null = null;
  private readonly url: string;
  private readonly cb: BridgeCallbacks;
  private closedManually = false;

  constructor(url: string, callbacks: BridgeCallbacks) {
    this.url = url;
    this.cb = callbacks;
  }

  connect(): void {
    void this.connectAsync();
  }

  private async connectAsync(): Promise<void> {
    if (typeof WebSocket === 'undefined') {
      this.cb.onTransportChange({ status: 'offline', reason: 'WebSocket unavailable in environment' });
      return;
    }
    this.closedManually = false;
    this.disconnectSocketOnly();
    this.cb.onTransportChange({ status: 'connecting', url: this.url });

    const token = await fetchLocalSessionToken();

    try {
      const protocols = token ? [`mind.token.${token}`] : undefined;
      const socket = protocols ? new WebSocket(this.url, protocols) : new WebSocket(this.url);
      this.ws = socket;

      socket.onopen = () => {
        this.cb.onTransportChange({ status: 'connected', url: this.url, connectedAgents: 1 });
      };

      socket.onmessage = (event) => {
        try {
          const parsed = BridgeInboundMessageSchema.safeParse(JSON.parse(String(event.data)));
          if (!parsed.success) return;
          const msg = parsed.data;
          switch (msg.type) {
            case 'hello':
              this.cb.onTransportChange({
                status: 'connected',
                url: this.url,
                connectedAgents: msg.connectedAgents,
              });
              if (msg.agents) {
                this.cb.onAgentPresence?.(msg.agents.map(toDomainAgentPresence));
              }
              if (msg.boards && msg.activeBoardId) {
                this.cb.onBoardsList?.(msg.boards, msg.activeBoardId);
              }
              break;
            case 'boards_list':
              this.cb.onBoardsList?.(msg.boards, msg.activeBoardId);
              break;
            case 'agent_presence':
              this.cb.onAgentPresence?.(msg.agents.map(toDomainAgentPresence));
              break;
            case 'board_snapshot': {
              const doc = parseBoardDocument(msg.board);
              if (doc.ok) this.cb.onBoardSnapshot(doc.value);
              break;
            }
            case 'node_upserted':
              this.cb.onNodeUpserted(toDomainNode(msg.node));
              break;
            case 'node_deleted':
              this.cb.onNodeDeleted(asNodeId(msg.nodeId));
              break;
            case 'edge_upserted':
              this.cb.onEdgeUpserted(toDomainEdge(msg.edge));
              break;
            case 'stroke_added':
              this.cb.onStrokeAdded?.(toDomainStroke(msg.stroke));
              break;
            case 'comment_added':
              this.cb.onCommentAdded(toDomainComment(msg.comment));
              break;
            case 'comment_ack':
              this.cb.onCommentAck(asCommentId(msg.commentId), msg.status);
              break;
            case 'review_status_changed':
              this.cb.onReviewStatusChanged(asNodeId(msg.nodeId), msg.reviewStatus);
              break;
            case 'hive_updated':
              this.cb.onHiveUpdated?.(toDomainHiveState(msg.hive));
              break;
          }
        } catch {
          // Ignore malformed bridge payloads
        }
      };

      socket.onerror = () => {
        this.cb.onTransportChange({
          status: 'error',
          url: this.url,
          message: 'Local bridge unreachable (run `npm run bridge`)',
        });
      };

      socket.onclose = () => {
        if (!this.closedManually) {
          this.cb.onTransportChange({
            status: 'offline',
            reason: 'Local-first mode',
          });
        }
      };
    } catch (err) {
      this.cb.onTransportChange({
        status: 'error',
        url: this.url,
        message: err instanceof Error ? err.message : 'Failed to open WebSocket',
      });
    }
  }

  private sendRaw(payload: unknown): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(payload));
    return true;
  }

  sendNodeUpsert(node: CanvasNode): boolean {
    return this.sendRaw({ type: 'op_node_upsert', node });
  }

  sendNodeDelete(nodeId: NodeId): boolean {
    return this.sendRaw({ type: 'op_node_delete', nodeId });
  }

  sendEdgeUpsert(edge: CanvasEdge): boolean {
    return this.sendRaw({ type: 'op_edge_upsert', edge });
  }

  sendEdgeDelete(edgeId: EdgeId): boolean {
    return this.sendRaw({ type: 'op_edge_delete', edgeId });
  }

  sendPrompterComment(comment: AnchoredComment): boolean {
    return this.sendRaw({ type: 'prompter_comment', comment });
  }

  sendStroke(stroke: FreehandStroke): boolean {
    return this.sendRaw({ type: 'stroke_added', stroke });
  }

  submitReviewDecision(review: ReviewSubmissionPayload): boolean {
    return this.sendRaw({ type: 'submit_review', review });
  }

  sendHiveSync(hive: HiveState): boolean {
    return this.sendRaw({ type: 'op_hive_sync', hive });
  }

  switchBoard(boardId: string, name?: string): boolean {
    return this.sendRaw({ type: 'switch_board', boardId, name });
  }

  syncBoard(board: BoardDocument): boolean {
    return this.sendRaw({ type: 'sync_board', board });
  }

  disconnect(): void {
    this.closedManually = true;
    this.disconnectSocketOnly();
    this.cb.onTransportChange({ status: 'offline', reason: 'Disconnected' });
  }

  private disconnectSocketOnly(): void {
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onerror = null;
      this.ws.onclose = null;
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}
