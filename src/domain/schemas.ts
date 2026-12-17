import { z } from 'zod';
import { isAllowedLocalEmbedUrl } from './security';
import {
  asAgentId,
  asClusterId,
  asCommentId,
  asEdgeId,
  asNodeId,
  asStrokeId,
  asTimestampMs,
  type AgentPresence,
  type AnchoredComment,
  type BoardDocument,
  type BoardSummary,
  type CanvasEdge,
  type CanvasNode,
  type FreehandStroke,
} from './types';

const Vec2Schema = z.object({
  x: z.number().finite().min(-16384).max(16384),
  y: z.number().finite().min(-16384).max(16384),
  z: z.number().finite().min(-16384).max(16384).optional(),
});

const ReviewLifecycleSchema = z.enum([
  'draft',
  'awaiting_review',
  'approved',
  'changes_requested',
]);

const BoardColorSchema = z.enum([
  'obsidian',
  'amber',
  'emerald',
  'cyan',
  'lavender',
  'rose',
  'white',
]);

const ShapeVariantSchema = z.enum([
  'rectangle',
  'circle',
  'diamond',
  'pill',
  'hexagon',
  'triangle',
]);

const BaseNodeSchema = z.object({
  id: z.string().min(1).max(128),
  title: z.string().min(1).max(200),
  clusterId: z.string().min(1).max(64),
  position: Vec2Schema,
  radius: z.number().finite().min(1).max(240).default(16),
  width: z.number().finite().min(40).max(2400).optional(),
  height: z.number().finite().min(32).max(2000).optional(),
  createdBy: z.string().min(1).max(128).default('agent-local'),
  createdAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative(),
  tags: z.array(z.string().max(48)).max(16).default([]),
});

const SafeImageUrlSchema = z
  .string()
  .min(1)
  .refine(
    (u) =>
      u.startsWith('data:image/') ||
      u.startsWith('http://127.0.0.1') ||
      u.startsWith('https://') ||
      u.startsWith('/'),
    'Image URL must be a safe data URL, local asset, or https URL',
  );

export const StickyNoteNodeSchema = BaseNodeSchema.extend({
  kind: z.literal('sticky_note'),
  body: z.string().max(2000).default(''),
  color: BoardColorSchema.default('amber'),
  votes: z.number().int().nonnegative().optional(),
});

export const ShapeNodeSchema = BaseNodeSchema.extend({
  kind: z.literal('shape'),
  shape: ShapeVariantSchema.default('rectangle'),
  body: z.string().max(1000).default(''),
  color: BoardColorSchema.default('obsidian'),
});

export const TextItemNodeSchema = BaseNodeSchema.extend({
  kind: z.literal('text_item'),
  text: z.string().max(2000).default(''),
  fontSize: z.enum(['sm', 'md', 'lg']).default('md'),
  color: BoardColorSchema.default('white'),
});

export const FrameNodeSchema = BaseNodeSchema.extend({
  kind: z.literal('frame'),
  subtitle: z.string().max(300).default(''),
  width: z.number().finite().min(160).max(2400).default(560),
  height: z.number().finite().min(120).max(2000).default(420),
  color: BoardColorSchema.default('obsidian'),
});

export const QuestionCardNodeSchema = BaseNodeSchema.extend({
  kind: z.literal('question_card'),
  prompt: z.string().min(1).max(2000),
  options: z.array(z.string().max(240)).max(8).default([]),
  selectedOption: z.string().max(240).optional(),
  customAnswer: z.string().max(2000).optional(),
  reviewStatus: ReviewLifecycleSchema.default('awaiting_review'),
});

export const ImageArtifactNodeSchema = BaseNodeSchema.extend({
  kind: z.literal('image_artifact'),
  imageUrl: SafeImageUrlSchema,
  caption: z.string().max(2000).default(''),
  modelFormat: z.string().max(64).optional(),
  aspectRatio: z.number().finite().min(0.25).max(4).default(1.33),
  revision: z.number().int().positive().optional(),
  reviewStatus: ReviewLifecycleSchema.optional(),
});

const RevisionSnapshotSchema = z.object({
  revision: z.number().int().positive(),
  mockupHtml: z.string().max(120_000).optional(),
  preset: z.enum(['sentinel_mech', 'hover_drone', 'plasma_blade']).optional(),
  objData: z.string().max(400_000).optional(),
  designNotes: z.string().max(6000).default(''),
  savedAt: z.number().int().nonnegative(),
});

export const MockupArtifactNodeSchema = BaseNodeSchema.extend({
  kind: z.literal('mockup_artifact'),
  mockupHtml: z.string().min(1).max(120_000),
  previewImageUrl: SafeImageUrlSchema.optional(),
  designNotes: z.string().max(6000).default(''),
  revision: z.number().int().positive().default(1),
  reviewStatus: ReviewLifecycleSchema.default('awaiting_review'),
  aspectRatio: z.number().finite().min(0.4).max(3).default(16 / 10),
  history: z.array(RevisionSnapshotSchema).max(12).optional(),
});

export const Model3DArtifactNodeSchema = BaseNodeSchema.extend({
  kind: z.literal('model_3d'),
  preset: z.enum(['sentinel_mech', 'hover_drone', 'plasma_blade']).default('sentinel_mech'),
  objData: z.string().max(400_000).optional(),
  glbDataBase64: z.string().max(6_000_000).optional(),
  accentHex: z.string().max(16).default('#93c5fd'),
  designNotes: z.string().max(6000).default(''),
  polyCountLabel: z.string().max(64).default('14.2k tris · PBR'),
  revision: z.number().int().positive().default(1),
  reviewStatus: ReviewLifecycleSchema.default('awaiting_review'),
  history: z.array(RevisionSnapshotSchema).max(12).optional(),
});

export const LiveEmbedNodeSchema = BaseNodeSchema.extend({
  kind: z.literal('live_embed'),
  embedUrl: z.string().refine(isAllowedLocalEmbedUrl, 'Live embeds must target localhost or 127.0.0.1'),
  notes: z.string().max(2000).optional(),
});

export const ThoughtCardNodeSchema = BaseNodeSchema.extend({
  kind: z.literal('thought_card'),
  content: z.string().max(8000),
  confidence: z.number().min(0).max(1).optional(),
});

export const ClusterHubNodeSchema = BaseNodeSchema.extend({
  kind: z.literal('cluster_hub'),
  subtitle: z.string().max(200).default(''),
  noteCount: z.number().int().nonnegative().default(0),
});

export const CanvasNodeSchema = z.discriminatedUnion('kind', [
  StickyNoteNodeSchema,
  ShapeNodeSchema,
  TextItemNodeSchema,
  FrameNodeSchema,
  QuestionCardNodeSchema,
  ImageArtifactNodeSchema,
  MockupArtifactNodeSchema,
  Model3DArtifactNodeSchema,
  LiveEmbedNodeSchema,
  ThoughtCardNodeSchema,
  ClusterHubNodeSchema,
]);

export const CanvasEdgeSchema = z.object({
  id: z.string().min(1).max(128),
  source: z.string().min(1).max(128),
  target: z.string().min(1).max(128),
  sourcePort: z.enum(['top', 'right', 'bottom', 'left']).optional(),
  targetPort: z.enum(['top', 'right', 'bottom', 'left']).optional(),
  label: z.string().max(120).default(''),
  kind: z.enum(['reasoning', 'critique', 'derives_from', 'reference', 'flow']).default('flow'),
  style: z.enum(['curved', 'straight', 'elbow']).optional(),
  dashed: z.boolean().optional(),
  color: BoardColorSchema.optional(),
  weight: z.number().min(0.1).max(3).default(1),
});

export const AnchoredCommentSchema = z.object({
  id: z.string().min(1).max(128),
  nodeId: z.string().min(1).max(128),
  author: z.enum(['prompter', 'agent']),
  authorName: z.string().min(1).max(80),
  body: z.string().min(1).max(4000),
  verdict: z.enum(['note', 'approve', 'request_changes']).default('note'),
  anchor: z.object({
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
  }),
  anchor3d: z
    .object({
      x: z.number().finite(),
      y: z.number().finite(),
      z: z.number().finite(),
    })
    .optional(),
  createdAt: z.number().int().nonnegative(),
  resolved: z.boolean().default(false),
  deliveryStatus: z.enum(['pending', 'delivered', 'failed']).default('delivered'),
});

export const FreehandStrokeSchema = z.object({
  id: z.string().min(1).max(128),
  points: z.array(Vec2Schema).min(2).max(2000),
  color: z.string().min(3).max(32).default('#ffffff'),
  width: z.number().finite().min(1).max(32).default(3),
  opacity: z.number().min(0.05).max(1).default(0.9),
  createdBy: z.string().min(1).max(128).default('prompter'),
  createdAt: z.number().int().nonnegative(),
});

export const HivePhaseSchema = z.enum(['diverging', 'critiquing', 'converging', 'locked']);
export const HiveRoleSchema = z.enum(['architect', 'designer', '3d', 'critic', 'builder', 'research', 'general']);
export const HiveTaskStatusSchema = z.enum(['open', 'claimed', 'in_review', 'done']);
export const HivePulseKindSchema = z.enum(['directive', 'insight', 'critique', 'handoff', 'consensus', 'blocker']);
export const HiveVoteStanceSchema = z.enum(['endorse', 'challenge', 'abstain']);
export const HiveActorProviderSchema = z.enum(['claude', 'chatgpt', 'gemini', 'deepseek', 'local', 'custom', 'prompter']);

export const HiveMemoryFactSchema = z.object({
  id: z.string().min(1).max(128),
  fact: z.string().min(1).max(400),
  addedBy: z.string().min(1).max(80),
  provider: HiveActorProviderSchema.default('custom'),
  pinned: z.boolean().default(true),
  votes: z.number().int().min(0).default(1),
  createdAt: z.number().int().nonnegative(),
});

export const HiveTaskSchema = z.object({
  id: z.string().min(1).max(128),
  title: z.string().min(1).max(200),
  role: HiveRoleSchema.default('general'),
  status: HiveTaskStatusSchema.default('open'),
  claimedBy: z.string().max(80).optional(),
  provider: z.enum(['claude', 'chatgpt', 'gemini', 'deepseek', 'local', 'custom']).optional(),
  nodeId: z.string().min(1).max(128).optional(),
  frameId: z.string().min(1).max(128).optional(),
  updatedAt: z.number().int().nonnegative(),
});

export const HivePulseSchema = z.object({
  id: z.string().min(1).max(128),
  fromName: z.string().min(1).max(80),
  fromProvider: HiveActorProviderSchema.default('custom'),
  toTarget: z.string().min(1).max(80).default('hive'),
  kind: HivePulseKindSchema.default('insight'),
  message: z.string().min(1).max(400),
  nodeId: z.string().min(1).max(128).optional(),
  createdAt: z.number().int().nonnegative(),
});

export const HiveVoteSchema = z.object({
  nodeId: z.string().min(1).max(128),
  voterId: z.string().min(1).max(128),
  voterName: z.string().min(1).max(80),
  provider: HiveActorProviderSchema.default('custom'),
  stance: HiveVoteStanceSchema.default('endorse'),
  reason: z.string().max(240).optional(),
  updatedAt: z.number().int().nonnegative(),
});

export const HiveStateSchema = z.object({
  goal: z.string().max(500).default(''),
  phase: HivePhaseSchema.default('diverging'),
  memory: z.array(HiveMemoryFactSchema).default([]),
  tasks: z.array(HiveTaskSchema).default([]),
  pulses: z.array(HivePulseSchema).default([]),
  votes: z.array(HiveVoteSchema).default([]),
});

export const BoardDocumentSchema = z.object({
  version: z.literal(1),
  boardId: z.string().min(1).max(128),
  name: z.string().min(1).max(160),
  nodes: z.array(CanvasNodeSchema),
  edges: z.array(CanvasEdgeSchema),
  comments: z.array(AnchoredCommentSchema),
  strokes: z.array(FreehandStrokeSchema).optional(),
  hive: HiveStateSchema.optional(),
});

export const AgentPresenceSchema = z.object({
  id: z.string().min(1).max(128),
  name: z.string().min(1).max(80),
  provider: z.enum(['claude', 'chatgpt', 'gemini', 'deepseek', 'local', 'custom']).default('custom'),
  color: z.string().min(3).max(32).default('#67e8f9'),
  role: z.string().max(48).optional(),
  position: Vec2Schema,
  action: z.string().max(120).default('viewing'),
  activeNodeId: z.string().min(1).max(128).optional(),
  lastSeenAt: z.number().int().nonnegative(),
});

const BoardSummarySchema = z.object({
  boardId: z.string().min(1),
  name: z.string().min(1),
  nodeCount: z.number().int().nonnegative(),
});

export const BridgeInboundMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('hello'),
    connectedAgents: z.number().int().nonnegative(),
    agents: z.array(AgentPresenceSchema).optional(),
    boards: z.array(BoardSummarySchema).optional(),
    activeBoardId: z.string().optional(),
  }),
  z.object({
    type: z.literal('boards_list'),
    boards: z.array(BoardSummarySchema),
    activeBoardId: z.string().min(1),
  }),
  z.object({
    type: z.literal('agent_presence'),
    agents: z.array(AgentPresenceSchema),
  }),
  z.object({
    type: z.literal('board_snapshot'),
    board: BoardDocumentSchema,
  }),
  z.object({
    type: z.literal('node_upserted'),
    node: CanvasNodeSchema,
  }),
  z.object({
    type: z.literal('node_deleted'),
    nodeId: z.string().min(1),
  }),
  z.object({
    type: z.literal('edge_upserted'),
    edge: CanvasEdgeSchema,
  }),
  z.object({
    type: z.literal('stroke_added'),
    stroke: FreehandStrokeSchema,
  }),
  z.object({
    type: z.literal('comment_added'),
    comment: AnchoredCommentSchema,
  }),
  z.object({
    type: z.literal('comment_ack'),
    commentId: z.string().min(1),
    status: z.enum(['delivered', 'failed']),
  }),
  z.object({
    type: z.literal('review_status_changed'),
    nodeId: z.string().min(1),
    reviewStatus: ReviewLifecycleSchema,
  }),
  z.object({
    type: z.literal('hive_updated'),
    hive: HiveStateSchema,
  }),
]);

export type BridgeInboundMessage = z.infer<typeof BridgeInboundMessageSchema>;

export function toDomainNode(raw: z.infer<typeof CanvasNodeSchema>): CanvasNode {
  const base = {
    id: asNodeId(raw.id),
    title: raw.title,
    clusterId: asClusterId(raw.clusterId),
    position: raw.position,
    radius: raw.radius,
    width: raw.width,
    height: raw.height,
    createdBy: raw.createdBy === 'prompter' ? ('prompter' as const) : asAgentId(raw.createdBy),
    createdAt: asTimestampMs(raw.createdAt),
    updatedAt: asTimestampMs(raw.updatedAt),
    tags: raw.tags,
  };
  switch (raw.kind) {
    case 'sticky_note':
      return { ...base, kind: 'sticky_note', body: raw.body, color: raw.color, votes: raw.votes };
    case 'shape':
      return { ...base, kind: 'shape', shape: raw.shape, body: raw.body, color: raw.color };
    case 'text_item':
      return { ...base, kind: 'text_item', text: raw.text, fontSize: raw.fontSize, color: raw.color };
    case 'frame':
      return { ...base, kind: 'frame', subtitle: raw.subtitle, width: raw.width, height: raw.height, color: raw.color };
    case 'question_card':
      return {
        ...base,
        kind: 'question_card',
        prompt: raw.prompt,
        options: raw.options,
        selectedOption: raw.selectedOption,
        customAnswer: raw.customAnswer,
        reviewStatus: raw.reviewStatus,
      };
    case 'image_artifact':
      return {
        ...base,
        kind: 'image_artifact',
        imageUrl: raw.imageUrl,
        caption: raw.caption,
        modelFormat: raw.modelFormat,
        aspectRatio: raw.aspectRatio,
        revision: raw.revision,
        reviewStatus: raw.reviewStatus,
      };
    case 'mockup_artifact':
      return {
        ...base,
        kind: 'mockup_artifact',
        mockupHtml: raw.mockupHtml,
        previewImageUrl: raw.previewImageUrl,
        designNotes: raw.designNotes,
        revision: raw.revision,
        reviewStatus: raw.reviewStatus,
        aspectRatio: raw.aspectRatio,
        history: raw.history,
      };
    case 'model_3d':
      return {
        ...base,
        kind: 'model_3d',
        preset: raw.preset,
        objData: raw.objData,
        glbDataBase64: raw.glbDataBase64,
        accentHex: raw.accentHex,
        designNotes: raw.designNotes,
        polyCountLabel: raw.polyCountLabel,
        revision: raw.revision,
        reviewStatus: raw.reviewStatus,
        history: raw.history,
      };
    case 'live_embed':
      return {
        ...base,
        kind: 'live_embed',
        embedUrl: raw.embedUrl,
        notes: raw.notes,
      };
    case 'thought_card':
      return { ...base, kind: 'thought_card', content: raw.content, confidence: raw.confidence };
    case 'cluster_hub':
      return { ...base, kind: 'cluster_hub', subtitle: raw.subtitle, noteCount: raw.noteCount };
  }
}

export function toDomainEdge(raw: z.infer<typeof CanvasEdgeSchema>): CanvasEdge {
  return {
    id: asEdgeId(raw.id),
    source: asNodeId(raw.source),
    target: asNodeId(raw.target),
    sourcePort: raw.sourcePort,
    targetPort: raw.targetPort,
    label: raw.label,
    kind: raw.kind,
    style: raw.style,
    dashed: raw.dashed,
    color: raw.color,
    weight: raw.weight,
  };
}

export function toDomainComment(raw: z.infer<typeof AnchoredCommentSchema>): AnchoredComment {
  return {
    id: asCommentId(raw.id),
    nodeId: asNodeId(raw.nodeId),
    author: raw.author,
    authorName: raw.authorName,
    body: raw.body,
    verdict: raw.verdict,
    anchor: raw.anchor,
    anchor3d: raw.anchor3d,
    createdAt: asTimestampMs(raw.createdAt),
    resolved: raw.resolved,
    deliveryStatus: raw.deliveryStatus,
  };
}

export type ParsedBoardSummary = BoardSummary;

export function toDomainStroke(raw: z.infer<typeof FreehandStrokeSchema>): FreehandStroke {
  return {
    id: asStrokeId(raw.id),
    points: raw.points,
    color: raw.color,
    width: raw.width,
    opacity: raw.opacity,
    createdBy: raw.createdBy === 'prompter' ? 'prompter' : asAgentId(raw.createdBy),
    createdAt: asTimestampMs(raw.createdAt),
  };
}

export function toDomainHiveState(raw: z.infer<typeof HiveStateSchema>): import('./types').HiveState {
  return {
    goal: raw.goal,
    phase: raw.phase,
    memory: raw.memory,
    tasks: raw.tasks.map((t) => ({
      ...t,
      nodeId: t.nodeId ? asNodeId(t.nodeId) : undefined,
      frameId: t.frameId ? asNodeId(t.frameId) : undefined,
    })),
    pulses: raw.pulses.map((p) => ({
      ...p,
      nodeId: p.nodeId ? asNodeId(p.nodeId) : undefined,
    })),
    votes: raw.votes.map((v) => ({
      ...v,
      nodeId: asNodeId(v.nodeId),
    })),
  };
}

export function toDomainAgentPresence(raw: z.infer<typeof AgentPresenceSchema>): AgentPresence {
  return {
    id: asAgentId(raw.id),
    name: raw.name,
    provider: raw.provider,
    color: raw.color,
    role: raw.role,
    position: raw.position,
    action: raw.action,
    activeNodeId: raw.activeNodeId ? asNodeId(raw.activeNodeId) : undefined,
    lastSeenAt: asTimestampMs(raw.lastSeenAt),
  };
}

export function parseBoardDocument(input: unknown):
  | { readonly ok: true; readonly value: BoardDocument }
  | { readonly ok: false; readonly error: string } {
  const parsed = BoardDocumentSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
    };
  }
  const d = parsed.data;
  return {
    ok: true,
    value: {
      version: d.version,
      boardId: d.boardId,
      name: d.name,
      nodes: d.nodes.map(toDomainNode),
      edges: d.edges.map(toDomainEdge),
      comments: d.comments.map(toDomainComment),
      strokes: d.strokes ? d.strokes.map(toDomainStroke) : [],
      hive: d.hive ? toDomainHiveState(d.hive) : undefined,
    },
  };
}
