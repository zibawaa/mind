/**
 * Branded domain primitives and discriminated unions for Mind — an infinite-canvas
 * Miro-class AI Agent & User Brain-Dive Whiteboard + 3D Orbital Mind Constellation.
 */

declare const brandSymbol: unique symbol;
export type Brand<T, B extends string> = T & { readonly [brandSymbol]: B };

export type NodeId = Brand<string, 'NodeId'>;
export type EdgeId = Brand<string, 'EdgeId'>;
export type CommentId = Brand<string, 'CommentId'>;
export type StrokeId = Brand<string, 'StrokeId'>;
export type ClusterId = Brand<string, 'ClusterId'>;
export type AgentId = Brand<string, 'AgentId'>;
export type TimestampMs = Brand<number, 'TimestampMs'>;

export const asNodeId = (v: string): NodeId => v as NodeId;
export const asEdgeId = (v: string): EdgeId => v as EdgeId;
export const asCommentId = (v: string): CommentId => v as CommentId;
export const asStrokeId = (v: string): StrokeId => v as StrokeId;
export const asClusterId = (v: string): ClusterId => v as ClusterId;
export const asAgentId = (v: string): AgentId => v as AgentId;
export const asTimestampMs = (v: number): TimestampMs => v as TimestampMs;

export interface Vec2 {
  readonly x: number;
  readonly y: number;
  /** Optional 3D depth coordinate for 3D orbital constellation projection */
  readonly z?: number;
}

export interface ViewportTransform {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
  readonly yaw?: number;
  readonly pitch?: number;
}

export type ReviewVerdict = 'note' | 'approve' | 'request_changes';
export type ReviewDeliveryStatus = 'pending' | 'delivered' | 'failed';
export type ReviewLifecycleStatus =
  | 'draft'
  | 'awaiting_review'
  | 'approved'
  | 'changes_requested';

export type AgentProvider = 'claude' | 'chatgpt' | 'gemini' | 'deepseek' | 'local' | 'custom';

export const AGENT_PROVIDER_STYLES: Record<
  AgentProvider,
  { readonly color: string; readonly bg: string; readonly label: string }
> = {
  claude: { color: '#fb923c', bg: 'rgba(251, 146, 60, 0.2)', label: 'Claude' },
  chatgpt: { color: '#34d399', bg: 'rgba(52, 211, 153, 0.2)', label: 'ChatGPT' },
  gemini: { color: '#60a5fa', bg: 'rgba(96, 165, 250, 0.2)', label: 'Gemini' },
  deepseek: { color: '#c084fc', bg: 'rgba(192, 132, 252, 0.2)', label: 'DeepSeek' },
  local: { color: '#f472b6', bg: 'rgba(244, 114, 182, 0.2)', label: 'Local LLM' },
  custom: { color: '#67e8f9', bg: 'rgba(103, 232, 249, 0.2)', label: 'AI Agent' },
};

export interface AgentPresence {
  readonly id: AgentId;
  readonly name: string;
  readonly provider: AgentProvider;
  readonly color: string;
  readonly role?: string;
  readonly position: Vec2;
  readonly action: string;
  readonly activeNodeId?: NodeId;
  readonly lastSeenAt: TimestampMs;
}

export type HivePhase = 'diverging' | 'critiquing' | 'converging' | 'locked';
export type HiveRole = 'architect' | 'designer' | '3d' | 'critic' | 'builder' | 'research' | 'general';
export type HiveTaskStatus = 'open' | 'claimed' | 'in_review' | 'done';
export type HivePulseKind = 'directive' | 'insight' | 'critique' | 'handoff' | 'consensus' | 'blocker';
export type HiveVoteStance = 'endorse' | 'challenge' | 'abstain';

export interface HiveMemoryFact {
  readonly id: string;
  readonly fact: string;
  readonly addedBy: string;
  readonly provider: AgentProvider | 'prompter';
  readonly pinned: boolean;
  readonly votes: number;
  readonly createdAt: number;
}

export interface HiveTask {
  readonly id: string;
  readonly title: string;
  readonly role: HiveRole;
  readonly status: HiveTaskStatus;
  readonly claimedBy?: string;
  readonly provider?: AgentProvider;
  readonly nodeId?: NodeId;
  readonly frameId?: NodeId;
  readonly updatedAt: number;
}

export interface HivePulse {
  readonly id: string;
  readonly fromName: string;
  readonly fromProvider: AgentProvider | 'prompter';
  readonly toTarget: string; // 'hive' | provider name | agent name | 'prompter'
  readonly kind: HivePulseKind;
  readonly message: string;
  readonly nodeId?: NodeId;
  readonly createdAt: number;
}

export interface HiveVote {
  readonly nodeId: NodeId;
  readonly voterId: string;
  readonly voterName: string;
  readonly provider: AgentProvider | 'prompter';
  readonly stance: HiveVoteStance;
  readonly reason?: string;
  readonly updatedAt: number;
}

export interface HiveState {
  readonly goal: string;
  readonly phase: HivePhase;
  readonly memory: readonly HiveMemoryFact[];
  readonly tasks: readonly HiveTask[];
  readonly pulses: readonly HivePulse[];
  readonly votes: readonly HiveVote[];
}

export function createDefaultHiveState(boardName = 'Mind Collective'): HiveState {
  return {
    goal: `Co-design "${boardName}" as one aligned multi-LLM Hive Mind — converge on architecture, UI, and 3D assets before coding.`,
    phase: 'diverging',
    memory: [],
    tasks: [],
    pulses: [],
    votes: [],
  };
}

export type BoardColorToken =
  | 'obsidian'
  | 'amber'
  | 'emerald'
  | 'cyan'
  | 'lavender'
  | 'rose'
  | 'white';

export const BOARD_COLORS: Record<
  BoardColorToken,
  { readonly bg: string; readonly border: string; readonly text: string; readonly swatch: string; readonly label: string }
> = {
  obsidian: {
    bg: 'rgba(18, 19, 26, 0.92)',
    border: 'rgba(255, 255, 255, 0.16)',
    text: '#f4f4f6',
    swatch: '#272936',
    label: 'Obsidian',
  },
  amber: {
    bg: 'rgba(54, 38, 14, 0.92)',
    border: 'rgba(253, 186, 116, 0.55)',
    text: '#fef3c7',
    swatch: '#fdba74',
    label: 'Solar Amber',
  },
  emerald: {
    bg: 'rgba(12, 44, 28, 0.92)',
    border: 'rgba(74, 222, 128, 0.5)',
    text: '#dcfce7',
    swatch: '#4ade80',
    label: 'Emerald',
  },
  cyan: {
    bg: 'rgba(12, 40, 52, 0.92)',
    border: 'rgba(103, 232, 249, 0.5)',
    text: '#cffafe',
    swatch: '#67e8f9',
    label: 'Ice Cyan',
  },
  lavender: {
    bg: 'rgba(38, 22, 58, 0.92)',
    border: 'rgba(192, 132, 252, 0.52)',
    text: '#f3e8ff',
    swatch: '#c084fc',
    label: 'Lavender',
  },
  rose: {
    bg: 'rgba(56, 18, 30, 0.92)',
    border: 'rgba(251, 113, 133, 0.52)',
    text: '#ffe4e6',
    swatch: '#fb7185',
    label: 'Rose',
  },
  white: {
    bg: 'rgba(244, 244, 248, 0.96)',
    border: 'rgba(255, 255, 255, 0.9)',
    text: '#09090d',
    swatch: '#ffffff',
    label: 'Starlight',
  },
};

export type ShapeVariant =
  | 'rectangle'
  | 'circle'
  | 'diamond'
  | 'pill'
  | 'hexagon'
  | 'triangle';

export type PortSide = 'top' | 'right' | 'bottom' | 'left';
export type EdgeRoutingStyle = 'curved' | 'straight' | 'elbow';

export interface AnchoredComment {
  readonly id: CommentId;
  readonly nodeId: NodeId;
  readonly author: 'prompter' | 'agent';
  readonly authorName: string;
  readonly body: string;
  readonly verdict: ReviewVerdict;
  readonly anchor: Vec2;
  /** Optional 3D model-space coordinate so pins orbit WITH the 3D mesh */
  readonly anchor3d?: { readonly x: number; readonly y: number; readonly z: number };
  readonly createdAt: TimestampMs;
  readonly resolved: boolean;
  readonly deliveryStatus: ReviewDeliveryStatus;
}

export interface RevisionSnapshot {
  readonly revision: number;
  readonly mockupHtml?: string;
  readonly preset?: Model3DPreset;
  readonly objData?: string;
  readonly designNotes: string;
  readonly savedAt: number;
}

export interface BoardSummary {
  readonly boardId: string;
  readonly name: string;
  readonly nodeCount: number;
}

/** Freehand drawing / highlighter stroke on the infinite board */
export interface FreehandStroke {
  readonly id: StrokeId;
  readonly points: readonly Vec2[];
  readonly color: string;
  readonly width: number;
  readonly opacity: number;
  readonly createdBy: AgentId | 'prompter';
  readonly createdAt: TimestampMs;
}

interface BaseNode {
  readonly id: NodeId;
  readonly title: string;
  readonly clusterId: ClusterId;
  readonly position: Vec2;
  readonly radius: number;
  readonly width?: number;
  readonly height?: number;
  readonly createdBy: AgentId | 'prompter';
  readonly createdAt: TimestampMs;
  readonly updatedAt: TimestampMs;
  readonly tags: readonly string[];
}

export interface StickyNoteNode extends BaseNode {
  readonly kind: 'sticky_note';
  readonly body: string;
  readonly color: BoardColorToken;
  readonly votes?: number;
}

export interface ShapeNode extends BaseNode {
  readonly kind: 'shape';
  readonly shape: ShapeVariant;
  readonly body: string;
  readonly color: BoardColorToken;
}

export interface TextItemNode extends BaseNode {
  readonly kind: 'text_item';
  readonly text: string;
  readonly fontSize: 'sm' | 'md' | 'lg';
  readonly color: BoardColorToken;
}

export interface FrameNode extends BaseNode {
  readonly kind: 'frame';
  readonly subtitle: string;
  readonly width: number;
  readonly height: number;
  readonly color: BoardColorToken;
}

/** Interactive AI Brain-Dive question card to pull clarity directly from the user's mind */
export interface QuestionCardNode extends BaseNode {
  readonly kind: 'question_card';
  readonly prompt: string;
  readonly options: readonly string[];
  readonly selectedOption?: string;
  readonly customAnswer?: string;
  readonly reviewStatus: ReviewLifecycleStatus;
}

export interface ImageArtifactNode extends BaseNode {
  readonly kind: 'image_artifact';
  readonly imageUrl: string;
  readonly caption: string;
  readonly modelFormat?: string;
  readonly aspectRatio: number;
  readonly revision?: number;
  readonly reviewStatus?: ReviewLifecycleStatus;
}

export interface MockupArtifactNode extends BaseNode {
  readonly kind: 'mockup_artifact';
  readonly mockupHtml: string;
  readonly previewImageUrl?: string;
  readonly designNotes: string;
  readonly revision: number;
  readonly reviewStatus: ReviewLifecycleStatus;
  readonly aspectRatio: number;
  readonly history?: readonly RevisionSnapshot[];
}

export type Model3DPreset = 'sentinel_mech' | 'hover_drone' | 'plasma_blade';

export interface Model3DArtifactNode extends BaseNode {
  readonly kind: 'model_3d';
  readonly preset: Model3DPreset;
  readonly objData?: string;
  readonly glbDataBase64?: string;
  readonly accentHex: string;
  readonly designNotes: string;
  readonly polyCountLabel: string;
  readonly revision: number;
  readonly reviewStatus: ReviewLifecycleStatus;
  readonly history?: readonly RevisionSnapshot[];
}

/** Opt-in localhost dev-server live preview card (strictly restricted to localhost/127.0.0.1) */
export interface LiveEmbedNode extends BaseNode {
  readonly kind: 'live_embed';
  readonly embedUrl: string;
  readonly notes?: string;
}

export interface ThoughtCardNode extends BaseNode {
  readonly kind: 'thought_card';
  readonly content: string;
  readonly confidence?: number;
}

export interface ClusterHubNode extends BaseNode {
  readonly kind: 'cluster_hub';
  readonly subtitle: string;
  readonly noteCount: number;
}

export type CanvasNode =
  | StickyNoteNode
  | ShapeNode
  | TextItemNode
  | FrameNode
  | QuestionCardNode
  | ImageArtifactNode
  | MockupArtifactNode
  | Model3DArtifactNode
  | LiveEmbedNode
  | ThoughtCardNode
  | ClusterHubNode;

export type EdgeKind = 'reasoning' | 'critique' | 'derives_from' | 'reference' | 'flow';

export interface CanvasEdge {
  readonly id: EdgeId;
  readonly source: NodeId;
  readonly target: NodeId;
  readonly sourcePort?: PortSide;
  readonly targetPort?: PortSide;
  readonly label: string;
  readonly kind: EdgeKind;
  readonly style?: EdgeRoutingStyle;
  readonly dashed?: boolean;
  readonly color?: BoardColorToken;
  readonly weight: number;
}

export type QualityPreset = 'fast' | 'high' | 'max';
export type ColorSwatchId = 'emerald' | 'cyan' | 'periwinkle' | 'lavender' | 'amber' | 'white';
export type MindViewMode = 'board' | 'orbit';

export interface VisualSettings {
  readonly color: ColorSwatchId;
  readonly glow: number;
  readonly glowSize: number;
  readonly nodeSize: number;
  readonly links: number;
  readonly rings: number;
  readonly lightBeads: number;
  readonly beadSpeed: number;
  readonly spin: number;
  readonly comets: boolean;
  readonly pulse: boolean;
  readonly stars: boolean;
  readonly folderNames: boolean;
  readonly saveGpuInBackground: boolean;
  readonly quality: QualityPreset;
}

export const COLOR_PALETTES: Record<
  ColorSwatchId,
  { readonly hex: string; readonly rgb: readonly [number, number, number]; readonly label: string }
> = {
  emerald: { hex: '#4ade80', rgb: [74, 222, 128], label: 'Mint Green' },
  cyan: { hex: '#67e8f9', rgb: [103, 232, 249], label: 'Ice Cyan' },
  periwinkle: { hex: '#818cf8', rgb: [129, 140, 248], label: 'Periwinkle' },
  lavender: { hex: '#c084fc', rgb: [192, 132, 252], label: 'Nebula Lavender' },
  amber: { hex: '#fdba74', rgb: [253, 186, 116], label: 'Solar Peach' },
  white: { hex: '#ffffff', rgb: [255, 255, 255], label: 'Pure White' },
};

export const DEFAULT_VISUAL_SETTINGS: VisualSettings = {
  color: 'white',
  glow: 2.2,
  glowSize: 1.0,
  nodeSize: 3.0,
  links: 0.9,
  rings: 0.08,
  lightBeads: 800,
  beadSpeed: 4.0,
  spin: 2.0,
  comets: true,
  pulse: true,
  stars: true,
  folderNames: true,
  saveGpuInBackground: true,
  quality: 'max',
};

export interface BoardDocument {
  readonly version: 1;
  readonly boardId: string;
  readonly name: string;
  readonly nodes: readonly CanvasNode[];
  readonly edges: readonly CanvasEdge[];
  readonly comments: readonly AnchoredComment[];
  readonly strokes?: readonly FreehandStroke[];
  readonly hive?: HiveState;
}

export type TransportState =
  | { readonly status: 'offline'; readonly reason?: string }
  | { readonly status: 'connecting'; readonly url: string }
  | { readonly status: 'connected'; readonly url: string; readonly connectedAgents: number }
  | { readonly status: 'error'; readonly url: string; readonly message: string };

export type BoardLoadState =
  | { readonly status: 'loading' }
  | { readonly status: 'empty' }
  | { readonly status: 'ready' }
  | { readonly status: 'partial'; readonly warnings: readonly string[] }
  | { readonly status: 'error'; readonly message: string };

export type CanvasTool =
  | 'select'
  | 'pan'
  | 'sticky'
  | 'shape'
  | 'text'
  | 'connect'
  | 'draw'
  | 'eraser'
  | 'frame'
  | 'comment';

export interface AudioHudTelemetry {
  readonly enabled: boolean;
  readonly lufsMomentary: number;
  readonly peakDbfs: number;
  readonly activeVoices: number;
  readonly noiseSuppressionActive: boolean;
}

export interface ReviewSubmissionPayload {
  readonly nodeId: NodeId;
  readonly decision: 'approved' | 'changes_requested';
  readonly summary: string;
  readonly comments: readonly AnchoredComment[];
  readonly submittedAt: TimestampMs;
}

export function isReviewableNode(
  node: CanvasNode,
): node is ImageArtifactNode | MockupArtifactNode | Model3DArtifactNode | QuestionCardNode {
  return (
    node.kind === 'image_artifact' ||
    node.kind === 'mockup_artifact' ||
    node.kind === 'model_3d' ||
    node.kind === 'question_card'
  );
}

/** Nodes rendered visibly on the interactive Miro Board canvas */
export function isBoardVisibleNode(node: CanvasNode): boolean {
  if (node.kind === 'cluster_hub') return false;
  if (node.kind === 'thought_card' && node.radius < 16) return false;
  return true;
}
