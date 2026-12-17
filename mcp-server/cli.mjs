#!/usr/bin/env node
/**
 * Mind Board CLI Tool Runner (Zero-Restart Agent Interface)
 *
 * Lets any AI agent with the `mind-board` skill call every Mind tool directly
 * against the running local bridge (http://127.0.0.1:47821) — no MCP restart needed.
 *
 * Usage:
 *   node mcp-server/cli.mjs <tool_name> '<json_args>'
 *   node mcp-server/cli.mjs <tool_name> --file args.json
 *   Get-Content args.json -Raw | node mcp-server/cli.mjs <tool_name> --stdin
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { readSessionToken, resolveSafeLocalImage } from './security.mjs';

const BRIDGE_URL = process.env.MIND_BRIDGE_URL || 'http://127.0.0.1:47821';
const DATA_DIR = path.resolve(process.cwd(), '.mind-data');
const DEFAULT_AGENT_NAME = process.env.MIND_AGENT_NAME || 'AI Agent';
const DEFAULT_AGENT_PROVIDER = process.env.MIND_AGENT_PROVIDER || 'custom';
const DEFAULT_AGENT_ID = process.env.MIND_AGENT_ID || '';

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

async function readArgs() {
  const flag = process.argv[3];
  if (!flag) return {};
  if (flag === '--file') {
    const filePath = process.argv[4];
    if (!filePath) throw new Error('Missing file path after --file');
    return JSON.parse(await fs.readFile(path.resolve(filePath), 'utf8'));
  }
  if (flag === '--stdin') {
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString('utf8').trim();
    return raw ? JSON.parse(raw) : {};
  }
  return JSON.parse(flag);
}

async function run() {
  const tool = process.argv[2];
  if (!tool) {
    console.error('Usage: node mcp-server/cli.mjs <tool_name> [json_args | --file path | --stdin]');
    process.exit(1);
  }
  const args = await readArgs();
  const now = Date.now();
  let result;

  switch (tool) {
    case 'mind_health':
      result = await bridgeFetch('/api/health', {}, args.agent);
      break;
    case 'mind_get_board_state': {
      const p = new URLSearchParams();
      p.set('compact', args.compact === false ? 'false' : 'true');
      if (args.sinceRev) p.set('sinceRev', String(Number(args.sinceRev)));
      if (args.frameId) p.set('frameId', String(args.frameId));
      if (Array.isArray(args.near) && args.near.length === 3) p.set('near', args.near.join(','));
      result = await bridgeFetch(`/api/board?${p.toString()}`, {}, args.agent);
      break;
    }
    case 'mind_patch_node':
      result = await bridgeFetch('/api/nodes/patch', { method: 'POST', body: JSON.stringify(args) }, args.agent);
      break;
    case 'mind_export_spec':
      result = await bridgeFetch('/api/spec', {}, args.agent);
      break;
    case 'mind_switch_board':
      result = await bridgeFetch('/api/boards/switch', { method: 'POST', body: JSON.stringify(args) }, args.agent);
      break;
    case 'mind_hive_sync':
      result =
        args.goal || args.phase
          ? await bridgeFetch('/api/hive/directive', { method: 'POST', body: JSON.stringify(args) }, args.agent)
          : await bridgeFetch('/api/hive', {}, args.agent);
      break;
    case 'mind_hive_remember':
      result = await bridgeFetch('/api/hive/memory', { method: 'POST', body: JSON.stringify(args) }, args.agent);
      break;
    case 'mind_hive_task':
      result = await bridgeFetch('/api/hive/tasks', { method: 'POST', body: JSON.stringify(args) }, args.agent);
      break;
    case 'mind_hive_pulse':
      result = await bridgeFetch('/api/hive/pulse', { method: 'POST', body: JSON.stringify(args) }, args.agent);
      break;
    case 'mind_hive_vote':
      result = await bridgeFetch('/api/hive/vote', { method: 'POST', body: JSON.stringify(args) }, args.agent);
      break;
    case 'mind_diagram':
      result = await bridgeFetch('/api/diagram', { method: 'POST', body: JSON.stringify(args) }, args.agent);
      break;
    case 'mind_cursor':
      result = await bridgeFetch('/api/presence', { method: 'POST', body: JSON.stringify(args) }, args.agent);
      break;
    case 'mind_clear_board':
      result = await bridgeFetch(
        '/api/clear',
        { method: 'POST', body: JSON.stringify({ name: args.name || 'Mind Collaborative Board', agent: args.agent }) },
        args.agent,
      );
      break;
    case 'mind_fit_frame':
      result = await bridgeFetch('/api/frames/fit', {
        method: 'POST',
        body: JSON.stringify({
          frameId: args.frameId,
          nodeIds: args.nodeIds,
          padding: Number(args.padding ?? 44),
        }),
      });
      break;
    case 'mind_batch':
      result = await bridgeFetch('/api/batch', {
        method: 'POST',
        body: JSON.stringify(args),
      });
      break;
    case 'mind_create_frame':
      result = await bridgeFetch('/api/nodes', {
        method: 'POST',
        body: JSON.stringify({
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
          createdBy: 'agent-mind',
          createdAt: now,
          updatedAt: now,
          tags: ['frame'],
        }),
      });
      break;
    case 'mind_post_sticky':
      result = await bridgeFetch('/api/nodes', {
        method: 'POST',
        body: JSON.stringify({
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
          createdBy: 'agent-mind',
          createdAt: now,
          updatedAt: now,
          tags: ['sticky'],
        }),
      });
      break;
    case 'mind_post_shape':
      result = await bridgeFetch('/api/nodes', {
        method: 'POST',
        body: JSON.stringify({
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
          createdBy: 'agent-mind',
          createdAt: now,
          updatedAt: now,
          tags: ['shape', args.shape || 'rectangle'],
        }),
      });
      break;
    case 'mind_post_text':
      result = await bridgeFetch('/api/nodes', {
        method: 'POST',
        body: JSON.stringify({
          id: args.id || `text-${now}`,
          kind: 'text_item',
          title: String(args.text || '').slice(0, 48) || 'Text',
          text: args.text,
          fontSize: args.fontSize || 'md',
          color: args.color || 'white',
          clusterId: 'memory',
          position: { x: Number(args.x ?? 0), y: Number(args.y ?? -320), z: 0 },
          radius: 14,
          createdBy: 'agent-mind',
          createdAt: now,
          updatedAt: now,
          tags: ['text'],
        }),
      });
      break;
    case 'mind_draw_stroke':
      result = await bridgeFetch('/api/strokes', {
        method: 'POST',
        body: JSON.stringify({
          id: `stroke-${now}`,
          points: args.points,
          color: args.color || '#67e8f9',
          width: Number(args.width ?? 4),
          opacity: Number(args.opacity ?? 0.85),
          createdBy: 'agent-mind',
          createdAt: now,
        }),
      });
      break;
    case 'mind_ask_brain_dive':
      result = await bridgeFetch('/api/nodes', {
        method: 'POST',
        body: JSON.stringify({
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
          createdBy: 'agent-mind',
          createdAt: now,
          updatedAt: now,
          tags: ['brain-dive', 'awaiting-review'],
        }),
      });
      break;
    case 'mind_post_mockup':
      result = await bridgeFetch('/api/nodes', {
        method: 'POST',
        body: JSON.stringify({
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
          createdBy: 'agent-mind',
          createdAt: now,
          updatedAt: now,
          tags: Array.isArray(args.tags) ? args.tags : ['mockup', 'awaiting-review'],
        }),
      });
      break;
    case 'mind_post_3d_model':
      result = await bridgeFetch('/api/nodes', {
        method: 'POST',
        body: JSON.stringify({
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
          createdBy: 'agent-mind',
          createdAt: now,
          updatedAt: now,
          tags: Array.isArray(args.tags) ? args.tags : ['3d-model', 'awaiting-review'],
        }),
      });
      break;
    case 'mind_post_image_artifact': {
      const imageUrl = await resolveImageUrl(args.imagePathOrDataUrl);
      result = await bridgeFetch('/api/nodes', {
        method: 'POST',
        body: JSON.stringify({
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
          createdBy: 'agent-mind',
          createdAt: now,
          updatedAt: now,
          tags: Array.isArray(args.tags) ? args.tags : ['artifact', 'awaiting-review'],
        }),
      });
      break;
    }
    case 'mind_connect_nodes':
      result = await bridgeFetch('/api/edges', {
        method: 'POST',
        body: JSON.stringify({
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
        }),
      });
      break;
    case 'mind_wait_for_review': {
      const params = new URLSearchParams({
        nodeId: String(args.nodeId),
        timeoutSeconds: String(Number(args.timeoutSeconds ?? 180)),
      });
      result = await bridgeFetch(`/api/reviews/wait?${params.toString()}`, {}, args.agent);
      break;
    }
    case 'mind_get_review_comments': {
      const params = new URLSearchParams();
      if (args.nodeId) params.set('nodeId', args.nodeId);
      if (args.onlyUnresolved !== false) params.set('unresolved', 'true');
      result = await bridgeFetch(`/api/comments?${params.toString()}`, {}, args.agent);
      break;
    }
    default:
      throw new Error(`Unknown Mind tool: ${tool}`);
  }

  console.log(JSON.stringify(result, null, 2));
}

run().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
