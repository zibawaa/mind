#!/usr/bin/env node
/**
 * Mind MCP Server (JSON-RPC 2.0 over stdio)
 *
 * Full Miro-class collaborative AI Board + Brain-Dive Discovery Protocol:
 * Gives AI agents every canvas tool (frames, sticky notes, shapes, text, freehand ink,
 * smart curved/elbow/straight connector arrows, interactive Brain-Dive question cards,
 * live HTML/CSS mockups, interactive 3D models, image artifacts) plus blocking
 * wait-for-review so agents deep-dive into the user's mind before coding.
 */

import path from 'node:path';
import readline from 'node:readline';
import { readSessionToken, resolveSafeLocalImage } from './security.mjs';

const BRIDGE_URL = process.env.MIND_BRIDGE_URL || 'http://127.0.0.1:47821';
const DATA_DIR = path.resolve(process.cwd(), '.mind-data');
const DEFAULT_AGENT_NAME = process.env.MIND_AGENT_NAME || 'AI Agent';
const DEFAULT_AGENT_PROVIDER = process.env.MIND_AGENT_PROVIDER || 'custom';
const DEFAULT_AGENT_ID = process.env.MIND_AGENT_ID || '';

const AGENT_SCHEMA = {
  type: 'object',
  description: 'Optional multi-LLM identity for live multiplayer cursor & attribution',
  properties: {
    id: { type: 'string' },
    name: { type: 'string', description: 'Display name on live cursor, e.g. "Claude", "ChatGPT", "Gemini · UX"' },
    provider: { type: 'string', enum: ['claude', 'chatgpt', 'gemini', 'deepseek', 'local', 'custom'] },
  },
};

const COLOR_ENUM = ['obsidian', 'amber', 'emerald', 'cyan', 'lavender', 'rose', 'white'];
const SHAPE_ENUM = ['rectangle', 'circle', 'diamond', 'pill', 'hexagon', 'triangle'];
const PORT_ENUM = ['top', 'right', 'bottom', 'left'];

const TOOLS = [
  {
    name: 'mind_get_board_state',
    description:
      'Read the Mind canvas in token-efficient compact format (default compact=true, 80% fewer tokens). Pass sinceRev from your previous call to get ONLY what changed since your last read (delta-only)!',
    inputSchema: {
      type: 'object',
      properties: {
        compact: { type: 'boolean', default: true },
        sinceRev: { type: 'number', default: 0, description: 'Pass prior rev number to receive only changed nodes/edges' },
        frameId: { type: 'string', description: 'Optional: read ONLY nodes inside this frame (saves ~85% tokens)' },
        near: { type: 'array', items: { type: 'number' }, description: 'Optional [x, y, radius] interest-grid spatial filter' },
      },
    },
  },
  {
    name: 'mind_patch_node',
    description:
      'Ultra-low-token (~20 tokens) partial update of an existing node (edit text/body, color, position, reviewStatus, or mockupHtml without resending the full node).',
    inputSchema: {
      type: 'object',
      properties: {
        agent: AGENT_SCHEMA,
        id: { type: 'string' },
        patch: { type: 'object', description: 'Fields to update, e.g. { body, color, position, title }' },
      },
      required: ['id', 'patch'],
    },
  },
  {
    name: 'mind_export_spec',
    description:
      'Compile the entire approved Mind board deterministically into a tight SPEC.md and TASKS.json so coding agents can execute with zero ambiguity and minimal tokens.',
    inputSchema: { type: 'object', properties: { agent: AGENT_SCHEMA } },
  },
  {
    name: 'mind_switch_board',
    description: 'Create or switch to an isolated project board workspace (e.g. "sentinel-game", "texting-app").',
    inputSchema: {
      type: 'object',
      properties: {
        agent: AGENT_SCHEMA,
        boardId: { type: 'string' },
        name: { type: 'string' },
      },
      required: ['boardId'],
    },
  },
  {
    name: 'mind_hive_sync',
    description:
      'HIVE MIND: Join/sync with the Collective Cortex (~120 tokens). Read the shared goal, phase (diverging/critiquing/converging/locked), locked collective memory axioms, swarm task board, and recent inter-LLM pulses — or update the goal/phase.',
    inputSchema: {
      type: 'object',
      properties: {
        agent: AGENT_SCHEMA,
        goal: { type: 'string', description: 'Optional: update the shared Hive Mind goal' },
        phase: { type: 'string', enum: ['diverging', 'critiquing', 'converging', 'locked'] },
      },
    },
  },
  {
    name: 'mind_hive_remember',
    description:
      'HIVE MIND: Pin, upvote, or remove a shared collective fact/axiom in Hive Memory so every LLM (Claude, ChatGPT, Gemini, DeepSeek) inherits it automatically in ~15 tokens.',
    inputSchema: {
      type: 'object',
      properties: {
        agent: AGENT_SCHEMA,
        action: { type: 'string', enum: ['add', 'upvote', 'remove'], default: 'add' },
        id: { type: 'string' },
        fact: { type: 'string', description: 'Concise shared truth or locked design decision (<= 24 words)' },
        pinned: { type: 'boolean', default: true },
      },
    },
  },
  {
    name: 'mind_hive_task',
    description:
      'HIVE MIND: Coordinate parallel swarm work with atomic first-claim-wins locks (create, claim, in_review, complete, release) so multiple LLMs never duplicate work.',
    inputSchema: {
      type: 'object',
      properties: {
        agent: AGENT_SCHEMA,
        action: { type: 'string', enum: ['create', 'claim', 'in_review', 'complete', 'release'], default: 'create' },
        taskId: { type: 'string' },
        title: { type: 'string' },
        role: { type: 'string', enum: ['architect', 'designer', '3d', 'critic', 'builder', 'research', 'general'], default: 'general' },
        nodeId: { type: 'string' },
        frameId: { type: 'string' },
      },
      required: ['action'],
    },
  },
  {
    name: 'mind_hive_pulse',
    description:
      'HIVE MIND: Emit a short synaptic thought, critique, consensus check, or handoff to another LLM or the entire Hive — fires a live glowing synaptic beam on the Mind canvas!',
    inputSchema: {
      type: 'object',
      properties: {
        agent: AGENT_SCHEMA,
        to: { type: 'string', default: 'hive', description: 'Target: "hive", "claude", "chatgpt", "gemini", "deepseek", "prompter"' },
        kind: { type: 'string', enum: ['directive', 'insight', 'critique', 'handoff', 'consensus', 'blocker'], default: 'insight' },
        message: { type: 'string' },
        nodeId: { type: 'string' },
      },
      required: ['message'],
    },
  },
  {
    name: 'mind_hive_vote',
    description:
      'HIVE MIND: Cast a cross-LLM consensus vote (endorse, challenge, abstain) on any board node/mockup/3D model to track collective alignment.',
    inputSchema: {
      type: 'object',
      properties: {
        agent: AGENT_SCHEMA,
        nodeId: { type: 'string' },
        stance: { type: 'string', enum: ['endorse', 'challenge', 'abstain'], default: 'endorse' },
        reason: { type: 'string' },
      },
      required: ['nodeId', 'stance'],
    },
  },
  {
    name: 'mind_diagram',
    description:
      'RECOMMENDED (saves 70%+ tokens & guarantees zero-overlap layouts): Build an entire frame, stickies, flowchart shapes, Brain-Dive question, live mockup, or 3D model + smart links in ONE ultra-compact call with deterministic auto-layout and live agent cursor tracking.',
    inputSchema: {
      type: 'object',
      properties: {
        agent: AGENT_SCHEMA,
        clearFirst: { type: 'boolean', default: false },
        boardName: { type: 'string' },
        boardTitle: { type: 'string', description: 'Optional heading placed cleanly 64px above the fitted frame' },
        layout: {
          type: 'string',
          enum: [
            'grid2x2_probe',
            'flowchart_vertical',
            'dag_layered',
            'swimlanes',
            'mindmap_radial',
            'er_schema',
            'column_stack',
            'row_strip',
            'manual',
          ],
          default: 'column_stack',
        },
        origin: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } } },
        frame: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            title: { type: 'string' },
            subtitle: { type: 'string' },
            color: { type: 'string', enum: COLOR_ENUM },
            padding: { type: 'number', default: 48 },
          },
        },
        items: {
          type: 'array',
          description: 'Compact items: { id, kind: "sticky"|"shape"|"question"|"mockup"|"model3d"|"text", shape?, color?, text?, prompt?, options?, html?, mockupPreset?: "obsidian_shell", preset?, notes?, branch?: "left"|"right" }',
          items: { type: 'object' },
        },
        links: {
          type: 'array',
          description: 'Compact tuples: ["sourceId", "targetId", "label?", "curved|straight|elbow|dashed"]',
          items: {},
        },
      },
      required: ['items'],
    },
  },
  {
    name: 'mind_cursor',
    description:
      'Move your live multiplayer agent cursor on the Mind board and update its status pill (e.g., "reviewing user flow", "thinking about HUD layout").',
    inputSchema: {
      type: 'object',
      properties: {
        agent: AGENT_SCHEMA,
        x: { type: 'number' },
        y: { type: 'number' },
        action: { type: 'string', default: 'exploring' },
        activeNodeId: { type: 'string' },
      },
      required: ['x', 'y'],
    },
  },
  {
    name: 'mind_clear_board',
    description:
      'Clear the Mind board to a fresh blank canvas for a brand-new product or brainstorming session.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', default: 'Mind Collaborative Board' },
      },
    },
  },
  {
    name: 'mind_fit_frame',
    description:
      'Automatically compute the exact pixel bounding box of child nodes and resize + recenter a Frame around them with clean padding and reserved 40px header space. ALWAYS call this after placing nodes inside a frame so nothing ever overflows!',
    inputSchema: {
      type: 'object',
      properties: {
        frameId: { type: 'string' },
        nodeIds: { type: 'array', items: { type: 'string' }, minItems: 1 },
        padding: { type: 'number', default: 44 },
      },
      required: ['frameId', 'nodeIds'],
    },
  },
  {
    name: 'mind_batch',
    description:
      'Atomically post multiple nodes, edges, strokes, and auto-fit frames in a single fast call, returning any layoutWarnings (overlaps or border overflows) so you can achieve pixel-perfect diagrams.',
    inputSchema: {
      type: 'object',
      properties: {
        clearFirst: { type: 'boolean', default: false },
        boardName: { type: 'string' },
        nodes: { type: 'array', items: { type: 'object' } },
        edges: { type: 'array', items: { type: 'object' } },
        strokes: { type: 'array', items: { type: 'object' } },
        fitFrames: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              frameId: { type: 'string' },
              nodeIds: { type: 'array', items: { type: 'string' } },
              padding: { type: 'number' },
            },
            required: ['frameId', 'nodeIds'],
          },
        },
      },
    },
  },
  {
    name: 'mind_create_frame',
    description:
      'Create a named Miro-style section frame on the Mind board to organize discovery stages (e.g., "1. Brain Dump", "2. User Flows", "3. Mockups & 3D", "4. Architecture").',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        title: { type: 'string' },
        subtitle: { type: 'string', default: '' },
        x: { type: 'number', default: 0 },
        y: { type: 'number', default: 0 },
        width: { type: 'number', default: 520 },
        height: { type: 'number', default: 560 },
        color: { type: 'string', enum: COLOR_ENUM, default: 'obsidian' },
      },
      required: ['title'],
    },
  },
  {
    name: 'mind_post_sticky',
    description:
      'Place a colored Miro sticky note onto the board to capture user ideas, pain points, constraints, hypotheses, or brainstorm clusters.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        title: { type: 'string', default: 'Sticky Note' },
        body: { type: 'string' },
        color: { type: 'string', enum: COLOR_ENUM, default: 'amber' },
        x: { type: 'number', default: -200 },
        y: { type: 'number', default: 0 },
        clusterId: { type: 'string', default: 'memory' },
      },
      required: ['body'],
    },
  },
  {
    name: 'mind_post_shape',
    description:
      'Place a Miro diagram/flowchart shape (rectangle, pill, diamond, circle, hexagon, triangle) onto the canvas to map user journeys, state machines, or system architecture.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        shape: { type: 'string', enum: SHAPE_ENUM, default: 'rectangle' },
        body: { type: 'string', description: 'Label text inside the shape' },
        color: { type: 'string', enum: COLOR_ENUM, default: 'cyan' },
        x: { type: 'number', default: 0 },
        y: { type: 'number', default: 0 },
        width: { type: 'number' },
        height: { type: 'number' },
        clusterId: { type: 'string', default: 'decisions' },
      },
      required: ['body'],
    },
  },
  {
    name: 'mind_post_text',
    description: 'Place free typographic heading or annotation text directly on the infinite canvas.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        text: { type: 'string' },
        fontSize: { type: 'string', enum: ['sm', 'md', 'lg'], default: 'md' },
        color: { type: 'string', enum: COLOR_ENUM, default: 'white' },
        x: { type: 'number', default: 0 },
        y: { type: 'number', default: -320 },
      },
      required: ['text'],
    },
  },
  {
    name: 'mind_draw_stroke',
    description:
      'Draw a freehand vector pen or highlighter stroke on the canvas (e.g., circling a key cluster, underlining a flow, or sketching a rough wireframe).',
    inputSchema: {
      type: 'object',
      properties: {
        points: {
          type: 'array',
          items: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } }, required: ['x', 'y'] },
          minItems: 2,
        },
        color: { type: 'string', default: '#67e8f9' },
        width: { type: 'number', default: 4 },
        opacity: { type: 'number', default: 0.85 },
      },
      required: ['points'],
    },
  },
  {
    name: 'mind_ask_brain_dive',
    description:
      'Post an interactive AI Brain-Dive Question Card with clickable options + custom input to pull deeper product, UX, or visual clarity directly out of the user’s mind. Follow immediately with mind_wait_for_review to pause until the user responds.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        title: { type: 'string', default: 'Brain-Dive Probe' },
        prompt: { type: 'string', description: 'Crisp, high-signal question digging deeper into what the user wants to build' },
        options: { type: 'array', items: { type: 'string' }, description: '2–5 concrete clickable choices' },
        x: { type: 'number', default: -460 },
        y: { type: 'number', default: 120 },
        clusterId: { type: 'string', default: 'decisions' },
      },
      required: ['prompt', 'options'],
    },
  },
  {
    name: 'mind_connect_nodes',
    description:
      'Connect any two Mind board items (shapes, stickies, questions, mockups, 3D models) with a smart Miro arrow (curved, elbow, or straight), optional dashed style, color, ports, and label.',
    inputSchema: {
      type: 'object',
      properties: {
        sourceId: { type: 'string' },
        targetId: { type: 'string' },
        sourcePort: { type: 'string', enum: PORT_ENUM },
        targetPort: { type: 'string', enum: PORT_ENUM },
        label: { type: 'string', default: '' },
        style: { type: 'string', enum: ['curved', 'straight', 'elbow'], default: 'curved' },
        dashed: { type: 'boolean', default: false },
        color: { type: 'string', enum: COLOR_ENUM, default: 'cyan' },
        kind: { type: 'string', enum: ['flow', 'reasoning', 'critique', 'derives_from', 'reference'], default: 'flow' },
      },
      required: ['sourceId', 'targetId'],
    },
  },
  {
    name: 'mind_post_mockup',
    description:
      'Design and publish a live HTML/CSS/SVG UI or app mockup onto the Mind board with design notes, lighting up an Awaiting Review beacon for the user.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        title: { type: 'string' },
        mockupHtml: { type: 'string' },
        designNotes: { type: 'string' },
        revision: { type: 'number', default: 1 },
        clusterId: { type: 'string', default: 'cards' },
        x: { type: 'number', default: 520 },
        y: { type: 'number', default: -120 },
        z: { type: 'number', default: 80 },
        tags: { type: 'array', items: { type: 'string' } },
      },
      required: ['title', 'mockupHtml'],
    },
  },
  {
    name: 'mind_post_3d_model',
    description:
      'Publish an interactive 3D game/product model onto Mind (built-in preset or raw Wavefront .obj geometry) with design notes so the user can spin it 360° in 3D, drop review pins, and approve or request changes.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        title: { type: 'string' },
        preset: { type: 'string', enum: ['sentinel_mech', 'hover_drone', 'plasma_blade'], default: 'sentinel_mech' },
        objData: { type: 'string' },
        accentHex: { type: 'string', default: '#93c5fd' },
        designNotes: { type: 'string' },
        polyCountLabel: { type: 'string', default: '14.2k tris · PBR' },
        revision: { type: 'number', default: 1 },
        clusterId: { type: 'string', default: 'reference' },
        x: { type: 'number', default: 520 },
        y: { type: 'number', default: 160 },
        z: { type: 'number', default: 100 },
        tags: { type: 'array', items: { type: 'string' } },
      },
      required: ['title'],
    },
  },
  {
    name: 'mind_post_image_artifact',
    description: 'Pin a local image or data URL onto the Mind board for visual review and spatial commenting.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        title: { type: 'string' },
        imagePathOrDataUrl: { type: 'string' },
        caption: { type: 'string' },
        clusterId: { type: 'string', default: 'reference' },
        x: { type: 'number', default: 520 },
        y: { type: 'number', default: 0 },
        z: { type: 'number', default: 95 },
        modelFormat: { type: 'string' },
        reviewStatus: { type: 'string', enum: ['draft', 'awaiting_review', 'approved', 'changes_requested'], default: 'awaiting_review' },
        tags: { type: 'array', items: { type: 'string' } },
      },
      required: ['title', 'imagePathOrDataUrl'],
    },
  },
  {
    name: 'mind_post_thought',
    description: 'Post a structured agent reasoning or architecture decision card onto the Mind board.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        title: { type: 'string' },
        content: { type: 'string' },
        clusterId: { type: 'string', default: 'decisions' },
        x: { type: 'number', default: 260 },
        y: { type: 'number', default: -80 },
        z: { type: 'number', default: 60 },
        confidence: { type: 'number', minimum: 0, maximum: 1 },
        tags: { type: 'array', items: { type: 'string' } },
      },
      required: ['title', 'content'],
    },
  },
  {
    name: 'mind_wait_for_review',
    description:
      'Pause and wait until the user answers a Brain-Dive question card or submits Approve / Request Changes on a mockup or 3D model. Returns decision, summary/answer, and all spatial (x, y) pinned comments.',
    inputSchema: {
      type: 'object',
      properties: {
        nodeId: { type: 'string' },
        timeoutSeconds: { type: 'number', default: 180, minimum: 5, maximum: 600 },
      },
      required: ['nodeId'],
    },
  },
  {
    name: 'mind_get_review_comments',
    description: 'Non-blocking read of anchored review comments on a node or the entire board.',
    inputSchema: {
      type: 'object',
      properties: {
        nodeId: { type: 'string' },
        onlyUnresolved: { type: 'boolean', default: true },
      },
    },
  },
];

async function resolveImageUrl(input) {
  return resolveSafeLocalImage(input, process.cwd());
}

async function bridgeFetch(endpoint, options = {}, agent = null) {
  const token = await readSessionToken(DATA_DIR);
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    'X-Mind-Agent-Name': agent?.name || DEFAULT_AGENT_NAME,
    'X-Mind-Provider': agent?.provider || DEFAULT_AGENT_PROVIDER,
    ...(agent?.id || DEFAULT_AGENT_ID ? { 'X-Mind-Agent-Id': agent?.id || DEFAULT_AGENT_ID } : {}),
  };
  const res = await fetch(`${BRIDGE_URL}${endpoint}`, {
    headers,
    ...options,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Bridge error (${res.status}): ${text}`);
  }
  return res.json();
}

async function handleToolCall(name, args = {}) {
  const now = Date.now();
  const agent = args.agent || null;

  if (name === 'mind_get_board_state') {
    const params = new URLSearchParams();
    params.set('compact', args.compact === false ? 'false' : 'true');
    if (args.sinceRev) params.set('sinceRev', String(Number(args.sinceRev)));
    if (args.frameId) params.set('frameId', String(args.frameId));
    if (Array.isArray(args.near) && args.near.length === 3) params.set('near', args.near.join(','));
    const board = await bridgeFetch(`/api/board?${params.toString()}`, {}, agent);
    return { content: [{ type: 'text', text: JSON.stringify(board) }] };
  }

  if (name === 'mind_patch_node') {
    const result = await bridgeFetch('/api/nodes/patch', { method: 'POST', body: JSON.stringify(args) }, agent);
    return { content: [{ type: 'text', text: JSON.stringify(result) }] };
  }

  if (name === 'mind_export_spec') {
    const result = await bridgeFetch('/api/spec', {}, agent);
    return { content: [{ type: 'text', text: JSON.stringify(result) }] };
  }

  if (name === 'mind_switch_board') {
    const result = await bridgeFetch('/api/boards/switch', { method: 'POST', body: JSON.stringify(args) }, agent);
    return { content: [{ type: 'text', text: JSON.stringify(result) }] };
  }

  if (name === 'mind_hive_sync') {
    const result =
      args.goal || args.phase
        ? await bridgeFetch('/api/hive/directive', { method: 'POST', body: JSON.stringify(args) }, agent)
        : await bridgeFetch('/api/hive', {}, agent);
    return { content: [{ type: 'text', text: JSON.stringify(result) }] };
  }

  if (name === 'mind_hive_remember') {
    const result = await bridgeFetch('/api/hive/memory', { method: 'POST', body: JSON.stringify(args) }, agent);
    return { content: [{ type: 'text', text: JSON.stringify(result) }] };
  }

  if (name === 'mind_hive_task') {
    const result = await bridgeFetch('/api/hive/tasks', { method: 'POST', body: JSON.stringify(args) }, agent);
    return { content: [{ type: 'text', text: JSON.stringify(result) }] };
  }

  if (name === 'mind_hive_pulse') {
    const result = await bridgeFetch('/api/hive/pulse', { method: 'POST', body: JSON.stringify(args) }, agent);
    return { content: [{ type: 'text', text: JSON.stringify(result) }] };
  }

  if (name === 'mind_hive_vote') {
    const result = await bridgeFetch('/api/hive/vote', { method: 'POST', body: JSON.stringify(args) }, agent);
    return { content: [{ type: 'text', text: JSON.stringify(result) }] };
  }

  if (name === 'mind_diagram') {
    const result = await bridgeFetch('/api/diagram', { method: 'POST', body: JSON.stringify(args) }, agent);
    return { content: [{ type: 'text', text: JSON.stringify(result) }] };
  }

  if (name === 'mind_cursor') {
    const result = await bridgeFetch('/api/presence', { method: 'POST', body: JSON.stringify(args) }, agent);
    return { content: [{ type: 'text', text: JSON.stringify(result) }] };
  }

  if (name === 'mind_clear_board') {
    const result = await bridgeFetch('/api/clear', {
      method: 'POST',
      body: JSON.stringify({ name: args.name || 'Mind Collaborative Board' }),
    });
    return { content: [{ type: 'text', text: JSON.stringify(result) }] };
  }

  if (name === 'mind_fit_frame') {
    const result = await bridgeFetch('/api/frames/fit', {
      method: 'POST',
      body: JSON.stringify({
        frameId: args.frameId,
        nodeIds: args.nodeIds,
        padding: Number(args.padding ?? 44),
      }),
    });
    return { content: [{ type: 'text', text: JSON.stringify(result) }] };
  }

  if (name === 'mind_batch') {
    const result = await bridgeFetch('/api/batch', {
      method: 'POST',
      body: JSON.stringify(args),
    });
    return { content: [{ type: 'text', text: JSON.stringify(result) }] };
  }

  if (name === 'mind_create_frame') {
    const node = {
      id: args.id || `frame-${now}`,
      kind: 'frame',
      title: args.title,
      subtitle: args.subtitle || '',
      width: Number(args.width ?? 520),
      height: Number(args.height ?? 560),
      color: args.color || 'obsidian',
      clusterId: 'memory',
      position: { x: Number(args.x ?? 0), y: Number(args.y ?? 0), z: 0 },
      radius: 20,
      createdBy: 'agent-mcp',
      createdAt: now,
      updatedAt: now,
      tags: ['frame'],
    };
    const result = await bridgeFetch('/api/nodes', { method: 'POST', body: JSON.stringify(node) });
    return { content: [{ type: 'text', text: JSON.stringify(result) }] };
  }

  if (name === 'mind_post_sticky') {
    const node = {
      id: args.id || `sticky-${now}`,
      kind: 'sticky_note',
      title: args.title || 'Sticky Note',
      body: args.body,
      color: args.color || 'amber',
      votes: 0,
      width: 196,
      height: 160,
      clusterId: args.clusterId || 'memory',
      position: { x: Number(args.x ?? -200), y: Number(args.y ?? 0), z: 15 },
      radius: 18,
      createdBy: 'agent-mcp',
      createdAt: now,
      updatedAt: now,
      tags: ['sticky'],
    };
    const result = await bridgeFetch('/api/nodes', { method: 'POST', body: JSON.stringify(node) });
    return { content: [{ type: 'text', text: JSON.stringify(result) }] };
  }

  if (name === 'mind_post_shape') {
    const node = {
      id: args.id || `shape-${now}`,
      kind: 'shape',
      title: args.shape || 'rectangle',
      shape: args.shape || 'rectangle',
      body: args.body,
      color: args.color || 'cyan',
      width: args.width ? Number(args.width) : undefined,
      height: args.height ? Number(args.height) : undefined,
      clusterId: args.clusterId || 'decisions',
      position: { x: Number(args.x ?? 0), y: Number(args.y ?? 0), z: 20 },
      radius: 18,
      createdBy: 'agent-mcp',
      createdAt: now,
      updatedAt: now,
      tags: ['shape', args.shape || 'rectangle'],
    };
    const result = await bridgeFetch('/api/nodes', { method: 'POST', body: JSON.stringify(node) });
    return { content: [{ type: 'text', text: JSON.stringify(result) }] };
  }

  if (name === 'mind_post_text') {
    const node = {
      id: args.id || `text-${now}`,
      kind: 'text_item',
      title: args.text.slice(0, 48),
      text: args.text,
      fontSize: args.fontSize || 'md',
      color: args.color || 'white',
      clusterId: 'memory',
      position: { x: Number(args.x ?? 0), y: Number(args.y ?? -320), z: 0 },
      radius: 14,
      createdBy: 'agent-mcp',
      createdAt: now,
      updatedAt: now,
      tags: ['text'],
    };
    const result = await bridgeFetch('/api/nodes', { method: 'POST', body: JSON.stringify(node) });
    return { content: [{ type: 'text', text: JSON.stringify(result) }] };
  }

  if (name === 'mind_draw_stroke') {
    const stroke = {
      id: `stroke-${now}`,
      points: args.points,
      color: args.color || '#67e8f9',
      width: Number(args.width ?? 4),
      opacity: Number(args.opacity ?? 0.85),
      createdBy: 'agent-mcp',
      createdAt: now,
    };
    const result = await bridgeFetch('/api/strokes', { method: 'POST', body: JSON.stringify(stroke) });
    return { content: [{ type: 'text', text: JSON.stringify(result) }] };
  }

  if (name === 'mind_ask_brain_dive') {
    const node = {
      id: args.id || `question-${now}`,
      kind: 'question_card',
      title: args.title || 'Brain-Dive Probe',
      prompt: args.prompt,
      options: Array.isArray(args.options) ? args.options : [],
      reviewStatus: 'awaiting_review',
      width: 360,
      height: 250,
      clusterId: args.clusterId || 'decisions',
      position: { x: Number(args.x ?? -460), y: Number(args.y ?? 120), z: 40 },
      radius: 24,
      createdBy: 'agent-mcp',
      createdAt: now,
      updatedAt: now,
      tags: ['brain-dive', 'awaiting-review'],
    };
    const result = await bridgeFetch('/api/nodes', { method: 'POST', body: JSON.stringify(node) });
    return { content: [{ type: 'text', text: JSON.stringify(result) }] };
  }

  if (name === 'mind_post_3d_model') {
    const node = {
      id: args.id || `model3d-${now}`,
      kind: 'model_3d',
      title: args.title,
      preset: args.preset || 'sentinel_mech',
      objData: typeof args.objData === 'string' ? args.objData : undefined,
      accentHex: args.accentHex || '#93c5fd',
      designNotes: args.designNotes || '',
      polyCountLabel: args.polyCountLabel || '14.2k tris · PBR',
      revision: Number(args.revision ?? 1),
      reviewStatus: 'awaiting_review',
      width: 310,
      height: 258,
      clusterId: args.clusterId || 'reference',
      position: { x: Number(args.x ?? 520), y: Number(args.y ?? 160), z: Number(args.z ?? 100) },
      radius: 28,
      createdBy: 'agent-mcp',
      createdAt: now,
      updatedAt: now,
      tags: Array.isArray(args.tags) ? args.tags : ['3d-model', 'awaiting-review'],
    };
    const result = await bridgeFetch('/api/nodes', { method: 'POST', body: JSON.stringify(node) });
    return { content: [{ type: 'text', text: JSON.stringify(result) }] };
  }

  if (name === 'mind_post_mockup') {
    const node = {
      id: args.id || `mockup-${now}`,
      kind: 'mockup_artifact',
      title: args.title,
      mockupHtml: args.mockupHtml,
      designNotes: args.designNotes || '',
      revision: Number(args.revision ?? 1),
      reviewStatus: 'awaiting_review',
      aspectRatio: 1.6,
      width: 310,
      height: 252,
      clusterId: args.clusterId || 'cards',
      position: { x: Number(args.x ?? 520), y: Number(args.y ?? -120), z: Number(args.z ?? 80) },
      radius: 28,
      createdBy: 'agent-mcp',
      createdAt: now,
      updatedAt: now,
      tags: Array.isArray(args.tags) ? args.tags : ['mockup', 'awaiting-review'],
    };
    const result = await bridgeFetch('/api/nodes', { method: 'POST', body: JSON.stringify(node) });
    return { content: [{ type: 'text', text: JSON.stringify(result) }] };
  }

  if (name === 'mind_post_image_artifact') {
    const imageUrl = await resolveImageUrl(args.imagePathOrDataUrl);
    const node = {
      id: args.id || `artifact-${now}`,
      kind: 'image_artifact',
      title: args.title,
      caption: args.caption || '',
      imageUrl,
      modelFormat: args.modelFormat,
      aspectRatio: 1.5,
      revision: 1,
      reviewStatus: args.reviewStatus || 'awaiting_review',
      width: 300,
      height: 248,
      clusterId: args.clusterId || 'reference',
      position: { x: Number(args.x ?? 520), y: Number(args.y ?? 0), z: Number(args.z ?? 95) },
      radius: 26,
      createdBy: 'agent-mcp',
      createdAt: now,
      updatedAt: now,
      tags: Array.isArray(args.tags) ? args.tags : ['artifact', 'awaiting-review'],
    };
    const result = await bridgeFetch('/api/nodes', { method: 'POST', body: JSON.stringify(node) });
    return { content: [{ type: 'text', text: JSON.stringify(result) }] };
  }

  if (name === 'mind_post_thought') {
    const node = {
      id: args.id || `thought-${now}`,
      kind: 'thought_card',
      title: args.title,
      content: args.content,
      confidence: typeof args.confidence === 'number' ? args.confidence : 0.85,
      clusterId: args.clusterId || 'decisions',
      position: { x: Number(args.x ?? 260), y: Number(args.y ?? -80), z: Number(args.z ?? 60) },
      radius: 20,
      createdBy: 'agent-mcp',
      createdAt: now,
      updatedAt: now,
      tags: Array.isArray(args.tags) ? args.tags : ['thought'],
    };
    const result = await bridgeFetch('/api/nodes', { method: 'POST', body: JSON.stringify(node) });
    return { content: [{ type: 'text', text: JSON.stringify(result) }] };
  }

  if (name === 'mind_connect_nodes') {
    const edge = {
      id: `edge-${args.sourceId}-${args.targetId}`,
      source: args.sourceId,
      target: args.targetId,
      sourcePort: args.sourcePort,
      targetPort: args.targetPort,
      label: args.label || '',
      style: args.style || 'curved',
      dashed: Boolean(args.dashed),
      color: args.color || 'cyan',
      kind: args.kind || 'flow',
      weight: 1.5,
    };
    const result = await bridgeFetch('/api/edges', { method: 'POST', body: JSON.stringify(edge) });
    return { content: [{ type: 'text', text: JSON.stringify(result) }] };
  }

  if (name === 'mind_wait_for_review') {
    const timeoutSeconds = Number(args.timeoutSeconds ?? 180);
    const params = new URLSearchParams({
      nodeId: String(args.nodeId),
      timeoutSeconds: String(timeoutSeconds),
    });
    const result = await bridgeFetch(`/api/reviews/wait?${params.toString()}`, {}, agent);
    return { content: [{ type: 'text', text: JSON.stringify(result) }] };
  }

  if (name === 'mind_get_review_comments') {
    const params = new URLSearchParams();
    if (args.nodeId) params.set('nodeId', args.nodeId);
    if (args.onlyUnresolved !== false) params.set('unresolved', 'true');
    const result = await bridgeFetch(`/api/comments?${params.toString()}`, {}, agent);
    return { content: [{ type: 'text', text: JSON.stringify(result) }] };
  }

  throw new Error(`Unknown tool: ${name}`);
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });

rl.on('line', async (line) => {
  if (!line.trim()) return;
  let req;
  try {
    req = JSON.parse(line);
  } catch {
    return;
  }
  const { id, method, params } = req;
  try {
    if (method === 'initialize') {
      process.stdout.write(
        JSON.stringify({
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: '2024-11-05',
            capabilities: { tools: {} },
            serverInfo: { name: 'mind-canvas-mcp', version: '0.3.0' },
          },
        }) + '\n',
      );
      return;
    }
    if (method === 'tools/list') {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result: { tools: TOOLS } }) + '\n');
      return;
    }
    if (method === 'tools/call') {
      const result = await handleToolCall(params?.name, params?.arguments);
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n');
      return;
    }
    if (id !== undefined) {
      process.stdout.write(
        JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } }) + '\n',
      );
    }
  } catch (err) {
    if (id !== undefined) {
      process.stdout.write(
        JSON.stringify({
          jsonrpc: '2.0',
          id,
          error: { code: -32000, message: err instanceof Error ? err.message : String(err) },
        }) + '\n',
      );
    }
  }
});
