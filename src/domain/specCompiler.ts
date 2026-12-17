import { BOARD_COLORS, isBoardVisibleNode, type BoardDocument } from './types';

export interface CompiledSpecResult {
  readonly markdown: string;
  readonly tasksJson: string;
}

/**
 * Deterministic Board -> Executable SPEC.md + TASKS.json Compiler.
 * Lets coding agents consume a tight ~500-token spec instead of re-reading raw canvas state.
 */
export function compileBoardToSpec(board: BoardDocument): CompiledSpecResult {
  const visible = board.nodes.filter(isBoardVisibleNode);
  const stickies = visible.filter((n) => n.kind === 'sticky_note');
  const questions = visible.filter((n) => n.kind === 'question_card');
  const shapes = visible.filter((n) => n.kind === 'shape');
  const artifacts = visible.filter(
    (n) => n.kind === 'mockup_artifact' || n.kind === 'model_3d' || n.kind === 'image_artifact',
  );

  const hive = board.hive;
  const hiveMemoryLines =
    hive && hive.memory.length > 0
      ? hive.memory.map((m) => `- ${m.pinned ? '**[LOCKED]** ' : ''}${m.fact} *(+${m.votes}, by ${m.addedBy})*`)
      : ['- *(None pinned yet)*'];
  const hiveTaskLines =
    hive && hive.tasks.length > 0
      ? hive.tasks.map(
          (t) =>
            `- \`[${t.status}]\` **${t.title}** *(role: ${t.role}${t.claimedBy ? `, owner: ${t.claimedBy}` : ''})*`,
        )
      : [];

  const lines: string[] = [
    `# ${board.name} — Product Specification`,
    '',
    `> Compiled from Mind Hive board \`${board.boardId}\` (${visible.length} items, ${board.edges.length} connections${hive ? `, Hive phase: \`${hive.phase}\`` : ''}).`,
    ...(hive?.goal ? ['', `**Hive Goal:** ${hive.goal}`] : []),
    '',
    '## 0. Collective Hive Memory (Locked Axioms)',
    ...hiveMemoryLines,
    ...(hiveTaskLines.length > 0 ? ['', '### Swarm Task Ledger', ...hiveTaskLines] : []),
    '',
    '## 1. Vision & Brainstorm Notes',
    ...(stickies.length > 0
      ? stickies.map((s) => `- **[${s.color}]** ${s.body} *(votes: ${s.votes ?? 0}, by ${String(s.createdBy)})*`)
      : ['- *(None yet)*']),
    '',
    '## 2. Locked Brain-Dive Decisions',
    ...(questions.length > 0
      ? questions.map((q) => {
          const answer = [q.selectedOption, q.customAnswer].filter(Boolean).join(' — ') || 'PENDING';
          return `- **Q:** ${q.prompt}\n  - **Decision:** ${answer} (\`${q.reviewStatus}\`)`;
        })
      : ['- *(None yet)*']),
    '',
    '## 3. User Flow & System Architecture',
    ...(shapes.length > 0
      ? shapes.map((sh) => {
          const outs = board.edges
            .filter((e) => e.source === sh.id)
            .map((e) => {
              const dst = visible.find((n) => n.id === e.target);
              const name = dst ? (dst.kind === 'shape' ? dst.body : dst.title) : String(e.target);
              return `→ **${name}**${e.label ? ` _(${e.label})_` : ''}`;
            });
          return `- \`[${sh.shape}]\` **${sh.body || sh.title}** ${outs.join(' ')}`;
        })
      : ['- *(None yet)*']),
    '',
    '## 4. Visual Mockups, 3D Models & Review Pins',
    ...(artifacts.length > 0
      ? artifacts.map((a) => {
          const pins = board.comments.filter((c) => c.nodeId === a.id);
          const notes = a.kind === 'image_artifact' ? a.caption : a.designNotes;
          const pinLines = pins.map(
            (p) =>
              `  - Pin (${Math.round(p.anchor.x * 100)}%, ${Math.round(p.anchor.y * 100)}%) [${p.resolved ? 'resolved' : 'open'}]: ${p.body}`,
          );
          return [
            `- **${a.title}** (\`${a.kind}\` v${a.revision ?? 1}, \`${a.reviewStatus ?? 'draft'}\`)`,
            notes ? `  - Design Notes: ${notes}` : '',
            ...pinLines,
          ]
            .filter(Boolean)
            .join('\n');
        })
      : ['- *(None yet)*']),
  ];

  const tasks = [
    ...questions
      .filter((q) => q.reviewStatus !== 'approved')
      .map((q) => ({ id: `task-${q.id}`, kind: 'decision', title: q.prompt, status: 'awaiting_user' })),
    ...artifacts.map((a) => ({
      id: `task-${a.id}`,
      kind: a.kind === 'model_3d' ? '3d_asset' : 'ui_build',
      title: `Build ${a.title} (v${a.revision ?? 1})`,
      status: a.reviewStatus === 'approved' ? 'ready' : 'awaiting_review',
    })),
  ];

  return {
    markdown: lines.join('\n'),
    tasksJson: JSON.stringify({ boardId: board.boardId, tasks }, null, 2),
  };
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Crisp standalone SVG vector export of the Mind board */
export function exportBoardToSvg(board: BoardDocument): string {
  const visible = board.nodes.filter(isBoardVisibleNode);
  if (visible.length === 0) {
    return '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"><rect width="100%" height="100%" fill="#040407"/></svg>';
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const n of visible) {
    const w = n.width ?? 220;
    const h = n.height ?? 160;
    minX = Math.min(minX, n.position.x - w * 0.5);
    maxX = Math.max(maxX, n.position.x + w * 0.5);
    minY = Math.min(minY, n.position.y - h * 0.5);
    maxY = Math.max(maxY, n.position.y + h * 0.5);
  }
  const pad = 64;
  const vx = Math.round(minX - pad);
  const vy = Math.round(minY - pad);
  const vw = Math.max(400, Math.round(maxX - minX + pad * 2));
  const vh = Math.max(300, Math.round(maxY - minY + pad * 2));

  const els: string[] = [
    `<rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="#040407"/>`,
  ];

  for (const n of visible) {
    const w = n.width ?? 220;
    const h = n.height ?? 140;
    const x = Math.round(n.position.x - w * 0.5);
    const y = Math.round(n.position.y - h * 0.5);
    const color =
      'color' in n && n.color ? BOARD_COLORS[n.color] : BOARD_COLORS.obsidian;
    const label =
      n.kind === 'sticky_note' || n.kind === 'shape'
        ? n.body || n.title
        : n.kind === 'text_item'
          ? n.text
          : n.title;
    els.push(
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${color.bg}" stroke="${color.border}" stroke-width="1.5"/>`,
      `<text x="${x + 14}" y="${y + 28}" fill="${color.text}" font-family="Inter, sans-serif" font-size="13" font-weight="600">${escapeXml(label.slice(0, 56))}</text>`,
    );
  }

  for (const e of board.edges) {
    const s = visible.find((n) => n.id === e.source);
    const t = visible.find((n) => n.id === e.target);
    if (!s || !t) continue;
    els.push(
      `<line x1="${s.position.x}" y1="${s.position.y}" x2="${t.position.x}" y2="${t.position.y}" stroke="#67e8f9" stroke-opacity="0.7" stroke-width="1.6"/>`,
    );
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}" width="${vw}" height="${vh}">${els.join('')}</svg>`;
}
