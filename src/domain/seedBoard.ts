import {
  asAgentId,
  asClusterId,
  asCommentId,
  asEdgeId,
  asNodeId,
  asTimestampMs,
  type AnchoredComment,
  type BoardDocument,
  type CanvasEdge,
  type CanvasNode,
} from './types';

function seededUnit(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export function createGameModelPreviewDataUrl(label: string, accentHex = '#93c5fd'): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="520" height="340" viewBox="0 0 520 340">
    <defs>
      <radialGradient id="g" cx="50%" cy="46%" r="55%">
        <stop offset="0%" stop-color="${accentHex}" stop-opacity="0.34"/>
        <stop offset="55%" stop-color="#11131a" stop-opacity="0.85"/>
        <stop offset="100%" stop-color="#050508" stop-opacity="1"/>
      </radialGradient>
    </defs>
    <rect width="520" height="340" fill="url(#g)"/>
    <g stroke="${accentHex}" stroke-width="1.5" fill="#0d111a" fill-opacity="0.72">
      <polygon points="260,52 318,96 302,172 218,172 202,96"/>
      <polygon points="218,172 246,172 238,256 206,256"/>
      <polygon points="274,172 302,172 314,256 282,256"/>
    </g>
    <circle cx="260" cy="112" r="14" fill="#ffffff" fill-opacity="0.92"/>
    <text x="18" y="318" fill="#e4e4e7" font-family="ui-monospace, monospace" font-size="12" opacity="0.82">${label}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function createCombatHudMockupHtml(title = 'Diegetic Combat HUD v1', accent = '#67e8f9'): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    *{box-sizing:border-box;margin:0;padding:0;font-family:Inter,system-ui,sans-serif}
    body{background:radial-gradient(circle at 55% 42%,#151b26 0%,#07080d 55%,#020204 100%);color:#f4f4f6;height:100vh;overflow:hidden;position:relative}
    .grid{position:absolute;inset:0;background-image:linear-gradient(rgba(255,255,255,.03) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.03) 1px,transparent 1px);background-size:32px 32px}
    .reticle{position:absolute;top:50%;left:50%;width:44px;height:44px;transform:translate(-50%,-50%);border:1px solid rgba(255,255,255,.45);border-radius:50%}
    .reticle::after{content:'';position:absolute;top:50%;left:50%;width:4px;height:4px;background:#fff;border-radius:50%;transform:translate(-50%,-50%);box-shadow:0 0 10px ${accent}}
    .top-bar{position:absolute;top:16px;left:50%;transform:translateX(-50%);display:flex;gap:14px;padding:6px 14px;border-radius:999px;background:rgba(10,12,18,.78);border:1px solid rgba(255,255,255,.12);font-size:11px;letter-spacing:.1em;color:#a5b4fc}
    .radar{position:absolute;top:16px;right:16px;width:82px;height:82px;border-radius:50%;background:rgba(8,10,15,.84);border:1px solid rgba(255,255,255,.16);display:flex;align-items:center;justify-content:center}
    .radar-ring{width:46px;height:46px;border-radius:50%;border:1px dashed rgba(255,255,255,.2)}
    .radar-blip{position:absolute;top:24px;right:24px;width:6px;height:6px;border-radius:50%;background:#fdba74;box-shadow:0 0 8px #fdba74}
    .vitals{position:absolute;bottom:18px;left:18px;width:210px;padding:12px 14px;border-radius:12px;background:rgba(10,12,18,.82);border:1px solid rgba(255,255,255,.12)}
    .row{display:flex;justify-content:space-between;font-size:10px;letter-spacing:.08em;color:#98a0b3;margin-bottom:5px}
    .bar{height:6px;border-radius:999px;background:rgba(255,255,255,.1);overflow:hidden;margin-bottom:9px}
    .fill-hp{width:84%;height:100%;background:linear-gradient(90deg,#ffffff,${accent});box-shadow:0 0 12px ${accent}}
    .fill-st{width:62%;height:100%;background:rgba(255,255,255,.7)}
    .ammo{position:absolute;bottom:18px;right:18px;padding:12px 16px;border-radius:12px;background:rgba(10,12,18,.82);border:1px solid rgba(255,255,255,.12);text-align:right}
    .ammo-big{font-size:26px;font-weight:700;letter-spacing:-.02em;line-height:1}
    .ammo-sub{font-size:10px;color:#8a91a4;margin-top:4px;letter-spacing:.08em}
    .tag{position:absolute;top:16px;left:16px;font-size:10px;padding:4px 9px;border-radius:999px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);color:#d4d8e4}
  </style></head><body>
    <div class="grid"></div>
    <div class="tag">${title}</div>
    <div class="top-bar"><span>N 042°</span><span>SECTOR 04 · SENTINEL VAULT</span><span>03:18</span></div>
    <div class="radar"><div class="radar-ring"></div><div class="radar-blip"></div></div>
    <div class="reticle"></div>
    <div class="vitals">
      <div class="row"><span>HULL INTEGRITY</span><span>84%</span></div>
      <div class="bar"><div class="fill-hp"></div></div>
      <div class="row"><span>THRUSTER CHARGE</span><span>62%</span></div>
      <div class="bar"><div class="fill-st"></div></div>
    </div>
    <div class="ammo">
      <div class="ammo-big">24 <span style="font-size:13px;color:#7d8597">/ 120</span></div>
      <div class="ammo-sub">PULSE RAIL · OVERCLOCK READY</div>
    </div>
  </body></html>`;
}

const NOTE_TOPICS: readonly string[] = [
  'odin-geolocator',
  'mesh-lod-pipeline',
  'shader-bloom-pass',
  'ik-foot-solver',
  'spatial-audio-bus',
  'npc-vision-cone',
  'pbr-roughness-lut',
  'hitbox-frame-data',
  'camera-spring-arm',
  'voxel-gi-probes',
  'particle-gpu-sort',
  'weapon-recoil-curve',
  'navmesh-tile-cache',
  'telemetry-ringbuf',
  'boss-phase-fsm',
  'foliage-wind-field',
];

export function createSeedBoard(): BoardDocument {
  const now = asTimestampMs(Date.now());
  const uiAgent = asAgentId('agent-ui-designer');
  const meshAgent = asAgentId('agent-mesh-architect');
  const productAgent = asAgentId('agent-product-mind');

  // 1. Miro-style Collaborative Frames (clean horizontal 3-stage product discovery flow!)
  const frameVisionId = asNodeId('frame-vision');
  const frameFlowId = asNodeId('frame-flow');
  const frameMockupsId = asNodeId('frame-mockups');

  const sticky1Id = asNodeId('sticky-vision-1');
  const sticky2Id = asNodeId('sticky-vision-2');
  const question1Id = asNodeId('question-combat-feel');

  const shapeStartId = asNodeId('shape-start');
  const shapeDecisionId = asNodeId('shape-decision');
  const shapeHudId = asNodeId('shape-hud-step');
  const shapeAudioId = asNodeId('shape-audio-engine');

  const hudMockupId = asNodeId('mockup-combat-hud-v1');
  const mechNodeId = asNodeId('artifact-sentinel-mech-v2');
  const titleTextId = asNodeId('text-board-heading');

  const nodes: CanvasNode[] = [
    // Board Heading Text (centered cleanly 56px above frames)
    {
      id: titleTextId,
      kind: 'text_item',
      title: 'Board Title',
      text: 'Sentinel — AI + User Mind Board',
      fontSize: 'lg',
      color: 'white',
      clusterId: asClusterId('memory'),
      position: { x: 0, y: -375, z: 0 },
      radius: 16,
      width: 520,
      height: 48,
      createdBy: productAgent,
      createdAt: now,
      updatedAt: now,
      tags: ['heading'],
    },

    // Section Frames (40px inside header bar + generous margins all around)
    {
      id: frameVisionId,
      kind: 'frame',
      title: '1. Brain Dump & Deep Dive',
      subtitle: 'Drop stickies, sketch ideas & answer AI probes',
      width: 480,
      height: 670,
      color: 'amber',
      clusterId: asClusterId('memory'),
      position: { x: -550, y: 20, z: -20 },
      radius: 20,
      createdBy: productAgent,
      createdAt: now,
      updatedAt: now,
      tags: ['frame', 'discovery'],
    },
    {
      id: frameFlowId,
      kind: 'frame',
      title: '2. User Flow & Systems',
      subtitle: 'Connect shapes with magnetic ports & arrows',
      width: 480,
      height: 670,
      color: 'cyan',
      clusterId: asClusterId('decisions'),
      position: { x: 0, y: 20, z: 0 },
      radius: 20,
      createdBy: productAgent,
      createdAt: now,
      updatedAt: now,
      tags: ['frame', 'architecture'],
    },
    {
      id: frameMockupsId,
      kind: 'frame',
      title: '3. Agent Mockups & 3D Models',
      subtitle: 'Click Review / Inspect 3D to pin & resume agent',
      width: 440,
      height: 670,
      color: 'lavender',
      clusterId: asClusterId('cards'),
      position: { x: 530, y: 20, z: 20 },
      radius: 20,
      createdBy: uiAgent,
      createdAt: now,
      updatedAt: now,
      tags: ['frame', 'mockups'],
    },

    // Frame 1 contents: Stickies + Interactive Brain-Dive Question Card
    {
      id: sticky1Id,
      kind: 'sticky_note',
      title: 'Player Fantasy',
      body: 'Minimal obsidian HUD — zero clutter, let players read enemy telegraphs in <40ms.',
      color: 'amber',
      votes: 3,
      width: 196,
      height: 156,
      clusterId: asClusterId('memory'),
      position: { x: -658, y: -158, z: 25 },
      radius: 18,
      createdBy: 'prompter',
      createdAt: now,
      updatedAt: now,
      tags: ['vision', 'sticky'],
    },
    {
      id: sticky2Id,
      kind: 'sticky_note',
      title: 'Audio Feel',
      body: 'Heavy metallic mech footsteps + lock-free ducking when reactor overcharges.',
      color: 'cyan',
      votes: 2,
      width: 196,
      height: 156,
      clusterId: asClusterId('memory'),
      position: { x: -442, y: -158, z: 30 },
      radius: 18,
      createdBy: productAgent,
      createdAt: now,
      updatedAt: now,
      tags: ['audio', 'sticky'],
    },
    {
      id: question1Id,
      kind: 'question_card',
      title: 'Core Combat Feel Probe',
      prompt: 'Before I finalize v2 mockups: what should the player feel during Sentinel combat?',
      options: [
        'Heavy tactical mech weight',
        'Fast arcade dash-and-shoot',
        'Stealthy precision weak-points',
      ],
      reviewStatus: 'awaiting_review',
      width: 400,
      height: 290,
      clusterId: asClusterId('decisions'),
      position: { x: -550, y: 145, z: 45 },
      radius: 24,
      createdBy: productAgent,
      createdAt: now,
      updatedAt: now,
      tags: ['brain-dive', 'question'],
    },

    // Frame 2 contents: Diverse Connected Miro Shapes
    {
      id: shapeStartId,
      kind: 'shape',
      title: 'Start',
      shape: 'pill',
      body: 'Player Enters Arena',
      color: 'emerald',
      width: 196,
      height: 68,
      clusterId: asClusterId('decisions'),
      position: { x: 0, y: -180, z: 20 },
      radius: 18,
      createdBy: productAgent,
      createdAt: now,
      updatedAt: now,
      tags: ['flow'],
    },
    {
      id: shapeDecisionId,
      kind: 'shape',
      title: 'Decision',
      shape: 'diamond',
      body: 'Reactor Core Exposed?',
      color: 'amber',
      width: 184,
      height: 136,
      clusterId: asClusterId('decisions'),
      position: { x: 0, y: -12, z: 30 },
      radius: 20,
      createdBy: productAgent,
      createdAt: now,
      updatedAt: now,
      tags: ['flow', 'decision'],
    },
    {
      id: shapeHudId,
      kind: 'shape',
      title: 'HUD Cue',
      shape: 'rectangle',
      body: 'Pulse Reticle + Weakpoint Glow',
      color: 'cyan',
      width: 188,
      height: 92,
      clusterId: asClusterId('decisions'),
      position: { x: -112, y: 175, z: 20 },
      radius: 18,
      createdBy: uiAgent,
      createdAt: now,
      updatedAt: now,
      tags: ['flow', 'ui'],
    },
    {
      id: shapeAudioId,
      kind: 'shape',
      title: 'Audio DSP',
      shape: 'hexagon',
      body: 'Lock-Free Priority Audio Cue',
      color: 'lavender',
      width: 192,
      height: 98,
      clusterId: asClusterId('fixes'),
      position: { x: 118, y: 175, z: 25 },
      radius: 18,
      createdBy: meshAgent,
      createdAt: now,
      updatedAt: now,
      tags: ['flow', 'audio'],
    },

    // Frame 3 contents: Live UI Mockup + Live Interactive 3D Model
    {
      id: hudMockupId,
      kind: 'mockup_artifact',
      title: 'Diegetic Combat HUD — v1 Mockup',
      clusterId: asClusterId('cards'),
      position: { x: 520, y: -120, z: 92 },
      radius: 28,
      width: 310,
      height: 252,
      createdBy: uiAgent,
      createdAt: now,
      updatedAt: now,
      tags: ['mockup', 'hud', 'awaiting-review'],
      mockupHtml: createCombatHudMockupHtml('Diegetic Combat HUD v1', '#67e8f9'),
      designNotes:
        'Zero-clutter obsidian HUD keeping 70% center screen open. Health/thrusters bottom-left, ammo bottom-right, threat radar top-right. Waiting for your review pins before coding.',
      revision: 1,
      reviewStatus: 'awaiting_review',
      aspectRatio: 16 / 10,
    },
    {
      id: mechNodeId,
      kind: 'model_3d',
      title: 'Sentinel Mech — v2 3D Model',
      clusterId: asClusterId('reference'),
      position: { x: 520, y: 166, z: 108 },
      radius: 28,
      width: 310,
      height: 258,
      createdBy: meshAgent,
      createdAt: now,
      updatedAt: now,
      tags: ['game-asset', '3d-model', 'pbr', 'awaiting-review'],
      preset: 'sentinel_mech',
      accentHex: '#93c5fd',
      designNotes:
        '3D silhouette blockout for the heavy patrol mech. Spin 360° or switch to Drop Pin mode to mark pauldron/core feedback before rigging.',
      polyCountLabel: '14.2k tris · PBR · 3D Mesh',
      revision: 2,
      reviewStatus: 'awaiting_review',
    },
  ];

  // Background 3D Orbit Constellation hubs & satellites (used in 3D Orbit Mind View)
  const clusterDefs: ReadonlyArray<{
    readonly id: string;
    readonly title: string;
    readonly notes: number;
    readonly angleDeg: number;
    readonly dist: number;
    readonly z: number;
  }> = [
    { id: 'memory', title: 'Vision', notes: 24, angleDeg: -156, dist: 120, z: 38 },
    { id: 'fixes', title: 'Audio', notes: 19, angleDeg: -18, dist: 144, z: -32 },
    { id: 'gotchas', title: 'Risks', notes: 16, angleDeg: 106, dist: 152, z: -48 },
    { id: 'cards', title: 'Mockups', notes: 14, angleDeg: -96, dist: 212, z: -34 },
    { id: 'decisions', title: 'Flows', notes: 33, angleDeg: 26, dist: 256, z: 54 },
    { id: 'reference', title: '3D Models', notes: 22, angleDeg: 174, dist: 266, z: -36 },
    { id: 'signaldesk', title: 'Brain Dive', notes: 21, angleDeg: -136, dist: 312, z: 62 },
    { id: 'docs', title: 'Specs', notes: 26, angleDeg: -46, dist: 304, z: 56 },
    { id: 'how-to', title: 'Reviews', notes: 18, angleDeg: 86, dist: 326, z: 28 },
  ];

  for (const c of clusterDefs) {
    const rad = (c.angleDeg * Math.PI) / 180;
    nodes.push({
      id: asNodeId(`cluster-${c.id}`),
      kind: 'cluster_hub',
      title: c.title,
      subtitle: `${c.notes} notes`,
      noteCount: c.notes,
      clusterId: asClusterId(c.id),
      position: {
        x: Math.round(Math.cos(rad) * c.dist),
        y: Math.round(Math.sin(rad) * c.dist),
        z: c.z,
      },
      radius: 14,
      createdBy: meshAgent,
      createdAt: now,
      updatedAt: now,
      tags: ['cluster', c.id],
    });
  }

  const satNodes: CanvasNode[] = [];
  for (let i = 0; i < 150; i++) {
    const cluster = clusterDefs[i % clusterDefs.length]!;
    const u1 = seededUnit(i * 3.1 + 1);
    const u2 = seededUnit(i * 7.3 + 2);
    const u3 = seededUnit(i * 11.7 + 3);
    const r = i % 9 === 0 ? 345 + u1 * 90 : 75 + u1 * 235;
    const theta = u2 * Math.PI * 2;
    const phi = Math.acos(2 * u3 - 1);
    const topic = NOTE_TOPICS[i % NOTE_TOPICS.length]!;
    satNodes.push({
      id: asNodeId(`sat-${i + 1}`),
      kind: 'thought_card',
      title: i === 0 ? 'odin-geolocator' : `${topic}-${(i % 23) + 1}`,
      clusterId: asClusterId(cluster.id),
      position: {
        x: Math.round(r * Math.sin(phi) * Math.cos(theta)),
        y: Math.round(r * Math.sin(phi) * Math.sin(theta)),
        z: Math.round(r * Math.cos(phi)),
      },
      radius: 5 + (i % 4),
      createdBy: productAgent,
      createdAt: now,
      updatedAt: now,
      tags: [cluster.id, 'constellation'],
      content: `Indexed knowledge node inside ${cluster.title}.`,
      confidence: 0.8,
    });
  }
  nodes.push(...satNodes);

  // Connected Miro Flowchart & Brain-Dive Arrows
  const edges: CanvasEdge[] = [
    {
      id: asEdgeId('edge-vision-to-flow'),
      source: sticky1Id,
      target: shapeStartId,
      sourcePort: 'right',
      targetPort: 'left',
      label: 'shapes UX',
      kind: 'flow',
      style: 'curved',
      color: 'amber',
      weight: 1.6,
    },
    {
      id: asEdgeId('edge-start-decision'),
      source: shapeStartId,
      target: shapeDecisionId,
      sourcePort: 'bottom',
      targetPort: 'top',
      label: 'combat starts',
      kind: 'flow',
      style: 'straight',
      color: 'emerald',
      weight: 1.6,
    },
    {
      id: asEdgeId('edge-decision-hud'),
      source: shapeDecisionId,
      target: shapeHudId,
      sourcePort: 'bottom',
      targetPort: 'top',
      label: 'yes — telegraph',
      kind: 'flow',
      style: 'elbow',
      color: 'cyan',
      weight: 1.6,
    },
    {
      id: asEdgeId('edge-decision-audio'),
      source: shapeDecisionId,
      target: shapeAudioId,
      sourcePort: 'right',
      targetPort: 'top',
      label: '15ms ducking',
      kind: 'flow',
      style: 'curved',
      color: 'lavender',
      weight: 1.6,
    },
    {
      id: asEdgeId('edge-hud-to-mockup'),
      source: shapeHudId,
      target: hudMockupId,
      sourcePort: 'right',
      targetPort: 'left',
      label: 'visualized as',
      kind: 'reasoning',
      style: 'curved',
      dashed: true,
      color: 'cyan',
      weight: 1.5,
    },
    {
      id: asEdgeId('edge-audio-to-mech'),
      source: shapeAudioId,
      target: mechNodeId,
      sourcePort: 'right',
      targetPort: 'left',
      label: 'drives 3D rig',
      kind: 'derives_from',
      style: 'curved',
      color: 'lavender',
      weight: 1.5,
    },
    {
      id: asEdgeId('edge-question-to-decision'),
      source: question1Id,
      target: shapeDecisionId,
      sourcePort: 'right',
      targetPort: 'left',
      label: 'informs pacing',
      kind: 'reasoning',
      style: 'curved',
      dashed: true,
      color: 'amber',
      weight: 1.4,
    },
  ];

  // Constellation edges for 3D Orbit mode
  let edgeSeq = 0;
  for (let i = 0; i < clusterDefs.length; i++) {
    edges.push(
      {
        id: asEdgeId(`edge-ch-${edgeSeq++}`),
        source: asNodeId(`cluster-${clusterDefs[i]!.id}`),
        target: asNodeId(`cluster-${clusterDefs[(i + 1) % clusterDefs.length]!.id}`),
        label: '',
        kind: 'reference',
        weight: 0.85,
      },
      {
        id: asEdgeId(`edge-ch-${edgeSeq++}`),
        source: asNodeId(`cluster-${clusterDefs[i]!.id}`),
        target: asNodeId(`cluster-${clusterDefs[(i + 3) % clusterDefs.length]!.id}`),
        label: '',
        kind: 'reasoning',
        weight: 0.65,
      },
    );
  }
  for (let i = 0; i < satNodes.length; i++) {
    const a = satNodes[i]!;
    edges.push({
      id: asEdgeId(`edge-hub-${edgeSeq++}`),
      source: a.id,
      target: asNodeId(`cluster-${String(a.clusterId)}`),
      label: '',
      kind: 'reference',
      weight: 0.55,
    });
    for (let k = 1; k <= 3; k++) {
      const b = satNodes[(i + k * 7) % satNodes.length]!;
      edges.push({
        id: asEdgeId(`edge-tri-${edgeSeq++}`),
        source: a.id,
        target: b.id,
        label: '',
        kind: 'reference',
        weight: 0.5,
      });
    }
  }

  const comments: AnchoredComment[] = [
    {
      id: asCommentId('comment-hud-1'),
      nodeId: hudMockupId,
      author: 'agent',
      authorName: 'UI Agent',
      body: 'Pinned threat radar top-right — click anywhere on the HUD to request spacing tweaks, then click Approve.',
      verdict: 'note',
      anchor: { x: 0.88, y: 0.2 },
      createdAt: now,
      resolved: false,
      deliveryStatus: 'delivered',
    },
    {
      id: asCommentId('comment-1'),
      nodeId: mechNodeId,
      author: 'prompter',
      authorName: 'Prompter',
      body: 'Love the chest reactor placement! Taper the pauldrons slightly more for isometric readability.',
      verdict: 'request_changes',
      anchor: { x: 0.32, y: 0.36 },
      createdAt: now,
      resolved: false,
      deliveryStatus: 'delivered',
    },
  ];

  return {
    version: 1,
    boardId: 'mind-default-board',
    name: 'Sentinel — Mind Collaborative Board',
    nodes,
    edges,
    comments,
    strokes: [],
    hive: {
      goal: 'Ship Sentinel Tactical Mech MVP: zero-clutter diegetic combat HUD, lock-free 15ms audio ducking, and crisp 3D Sentinel Mech silhouette.',
      phase: 'critiquing',
      memory: [
        {
          id: 'mem-1',
          fact: 'Keep center 70% of combat HUD completely open — vitals bottom-left, ammo bottom-right, radar top-right.',
          addedBy: 'ChatGPT · UI',
          provider: 'chatgpt',
          pinned: true,
          votes: 3,
          createdAt: Number(now) - 180_000,
        },
        {
          id: 'mem-2',
          fact: 'Audio DSP callback must stay strictly lock-free with 15ms ramp ducking & -0.3 dBFS brickwall ceiling.',
          addedBy: 'Claude · Architect',
          provider: 'claude',
          pinned: true,
          votes: 4,
          createdAt: Number(now) - 120_000,
        },
        {
          id: 'mem-3',
          fact: 'Expose glowing chest reactor core during overdrive so players read vulnerability in <200ms.',
          addedBy: 'Gemini · 3D',
          provider: 'gemini',
          pinned: true,
          votes: 3,
          createdAt: Number(now) - 60_000,
        },
      ],
      tasks: [
        {
          id: 'task-arch-loop',
          title: 'Map core combat loop & audio trigger branches',
          role: 'architect',
          status: 'done',
          claimedBy: 'Claude · Architect',
          provider: 'claude',
          nodeId: shapeDecisionId,
          frameId: frameFlowId,
          updatedAt: Number(now) - 90_000,
        },
        {
          id: 'task-hud-v1',
          title: 'Design Diegetic Combat HUD v1 & wait for spatial pins',
          role: 'designer',
          status: 'in_review',
          claimedBy: 'ChatGPT · UI',
          provider: 'chatgpt',
          nodeId: hudMockupId,
          frameId: frameMockupsId,
          updatedAt: Number(now) - 45_000,
        },
        {
          id: 'task-mech-v2',
          title: 'Refine Sentinel Mech 3D pauldron bevels & reactor glow',
          role: '3d',
          status: 'in_review',
          claimedBy: 'Gemini · 3D',
          provider: 'gemini',
          nodeId: mechNodeId,
          frameId: frameMockupsId,
          updatedAt: Number(now) - 30_000,
        },
        {
          id: 'task-critic-audit',
          title: 'Stress-test readability & pacing tradeoffs before locking SPEC',
          role: 'critic',
          status: 'open',
          nodeId: question1Id,
          frameId: frameVisionId,
          updatedAt: Number(now) - 15_000,
        },
      ],
      pulses: [
        {
          id: 'pulse-1',
          fromName: 'Claude · Architect',
          fromProvider: 'claude',
          toTarget: 'chatgpt',
          kind: 'handoff',
          message: 'Combat loop branches wired — HUD can stay minimal except when Reactor Core is exposed.',
          nodeId: hudMockupId,
          createdAt: Number(now) - 70_000,
        },
        {
          id: 'pulse-2',
          fromName: 'Gemini · 3D',
          fromProvider: 'gemini',
          toTarget: 'hive',
          kind: 'insight',
          message: 'Sentinel Mech v2 mesh uploaded (14.2k tris) — ready for pauldron taper review pins.',
          nodeId: mechNodeId,
          createdAt: Number(now) - 35_000,
        },
        {
          id: 'pulse-3',
          fromName: 'DeepSeek · Critic',
          fromProvider: 'deepseek',
          toTarget: 'gemini',
          kind: 'critique',
          message: 'Pauldron silhouette reads cleanly at 3/4 isometric; suggest slightly brighter cyan core rim.',
          nodeId: mechNodeId,
          createdAt: Number(now) - 12_000,
        },
      ],
      votes: [
        {
          nodeId: hudMockupId,
          voterId: 'claude-arch',
          voterName: 'Claude · Architect',
          provider: 'claude',
          stance: 'endorse',
          reason: 'Zero center-screen clutter aligns with combat loop',
          updatedAt: Number(now) - 40_000,
        },
        {
          nodeId: hudMockupId,
          voterId: 'gemini-3d',
          voterName: 'Gemini · 3D',
          provider: 'gemini',
          stance: 'endorse',
          reason: 'Radar contrast pairs well with mech telemetry',
          updatedAt: Number(now) - 25_000,
        },
        {
          nodeId: mechNodeId,
          voterId: 'chatgpt-ui',
          voterName: 'ChatGPT · UI',
          provider: 'chatgpt',
          stance: 'endorse',
          reason: 'Strong focal silhouette against dark arena',
          updatedAt: Number(now) - 20_000,
        },
      ],
    },
  };
}
