<div align="center">
  <img src="assets/board-screenshot.png" alt="Mind — Infinite AI Whiteboard & Review Studio" width="100%" />

  <br />
  <br />

  <img src="assets/mind-icon-1024.png" alt="Mind App Icon" width="76" height="76" />

  <h1>Mind</h1>

  <p>
    <strong>Think visually with your AI before writing a single line of code.</strong><br />
    A local-first infinite obsidian whiteboard, live UI &amp; 3D review studio, and optional multi-LLM <strong>Hive Mind</strong> powered by MCP.
  </p>

  <p>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-0f172a?style=flat-square&labelColor=090a10&color=67e8f9" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/MCP-27%20Tools-0f172a?style=flat-square&labelColor=090a10&color=c084fc" alt="27 MCP Tools" />
    <img src="https://img.shields.io/badge/local--first-Zero%20API%20Keys-0f172a?style=flat-square&labelColor=090a10&color=4ade80" alt="Local-First Zero API Keys" />
    <img src="https://img.shields.io/badge/stack-React%20%2B%20Tauri%20%2B%20Rust-0f172a?style=flat-square&labelColor=090a10&color=fdba74" alt="React + Tauri + Rust" />
  </p>

  <p>
    <a href="#60-second-quick-start">Quick Start</a> ·
    <a href="#works-great-with-1-ai--or-a-hive-mind">Solo AI &amp; Hive Mind</a> ·
    <a href="#features">Features</a> ·
    <a href="#security-by-default">Security</a> ·
    <a href="#we-want-your-feedback">Give Feedback</a>
  </p>
</div>

---

## Why Mind?

Describing a UI layout, game HUD, user flow, or 3D model in pure chat text takes 10 back-and-forth turns and burns thousands of tokens.

With **Mind**, your AI draws directly onto a clean infinite canvas, drops live HTML/CSS mockups or 3D meshes, and **pauses waiting for your visual feedback**. Click the exact pixel you want changed, drop a numbered pin (or speak via mic), and hit **Approve & Resume** — then compile the approved board straight into an executable `SPEC.md`.

---

## Works Great With 1 AI — Or a Hive Mind

- **Solo AI Mode (Default):** Clean, distraction-free 2D infinite whiteboard tailored for a single assistant (just **Gemini**, **Claude**, **ChatGPT**, or a local CLI model). Zero clutter, guided by a built-in **5-step Connect AI & Tools Walkthrough**.
- **Hive Mind Mode (Opt-In Toggle):** Flip **`Hive Mind: On`** whenever you connect 2+ AIs together. Unlocks **Collective Hive Memory** (locked axioms inherited in ~15 tokens), **atomic first-claim-wins Swarm Tasks** (so models never duplicate work), **cross-LLM consensus voting**, **live multiplayer cursors**, and glowing **synaptic handoff beams**.
- **Experimental 3D Constellation View:** Tucked quietly inside the **`···` (More)** menu whenever you want to orbit your knowledge graph in 3D space.

---

## 60-Second Quick Start

**Requirements:** Node.js 20+ (Rust optional if building the native Tauri desktop binary).

```bash
# 1. Clone & install
git clone https://github.com/zibawaa/mind.git
cd mind
npm install

# 2. Install the AI agent skill (works with Gemini, Claude, ChatGPT/Codex & CLI agents)
npm run skill:install
```

Open **two terminals**:

```bash
# Terminal 1 — Start the local-only MCP & WebSocket bridge (127.0.0.1:47821)
npm run bridge

# Terminal 2 — Launch the Mind canvas (http://localhost:1420)
npm run dev
```

Open **`http://localhost:1420`** — the built-in **Welcome & Connect AI Guide** walks you step-by-step through connecting your AI and trying every board tool.

---

## Live Review Studio & 3D Turntable

| Spatial UI Review Studio (Pin Feedback & Diff) | Zero-Dependency 3D Turntable Viewer |
| :---: | :---: |
| <img src="assets/review-studio-screenshot.png" alt="Mind Spatial UI Review Studio" width="100%" /> | <img src="assets/studio-3d-screenshot.png" alt="Mind 3D Turntable Viewer" width="100%" /> |

---

## Features

| Capability | What It Does |
| --- | --- |
| **Miro-Class Infinite Obsidian Board** | Sticky notes, 6 flowchart shapes, magnetic curved/elbow/straight arrows, freehand pen/highlighter, section frames that move children together, magnetic snap guides, `Shift+Drag` marquee alignment, and native drag-and-drop (`.png`, `.jpg`, `.svg`, `.obj`, `.glb`, `.md`). |
| **Live UI Review Studio & Diff** | Agents push sandboxed HTML/CSS mockups (`mind_diagram` / `mind_patch_node`). Drop numbered spatial `(x, y)` feedback pins, dictate notes with Web Speech **Mic**, inspect **`v1 \| v2 \| Compare Diff`** side-by-side, and click **Approve & Resume**. |
| **Zero-Dependency 3D Model Viewer** | Spin `.obj` and binary glTF 2.0 `.glb` models 360° directly on the board, toggle wireframe/auto-rotate, and drop true **3D orbiting surface pins** (`anchor3d`) that rotate with the mesh. |
| **Token-Lean Agent Protocol** | 1-call auto-layout `mind_diagram` (8 layout engines: `grid2x2_probe`, `flowchart_vertical`, `dag_layered`, `swimlanes`, `mindmap_radial`, `er_schema`, `column_stack`, `row_strip`), delta-only reads (`sinceRev`), surgical `mind_patch_node`, and 1-click `SPEC.md` + `TASKS.json` compilation. |
| **Opt-In Multi-LLM Hive Mind** | Toggle **Hive Mind: On** for shared Collective Memory axioms, atomic `409`-protected task locks (`mind_hive_task`), inter-LLM synaptic beams (`mind_hive_pulse`), consensus votes (`mind_hive_vote`), and a 1-click **4-AI Live Preview**. |
| **Localhost Live App Embeds & Multi-Board** | Mount running `localhost` dev servers inside the canvas, switch isolated project boards from the top-left menu, and jump anywhere with `Ctrl+K`. |

---

## Connecting Any AI Assistant

Mind ships with **both** a full **MCP Server** (`mcp-server/index.mjs`) and a **zero-restart CLI runner** (`mcp-server/cli.mjs`):

```json
{
  "mcpServers": {
    "mind": {
      "command": "node",
      "args": ["/path/to/mind/mcp-server/index.mjs"]
    }
  }
}
```

<details>
<summary><strong>View all 27 MCP & CLI tools</strong></summary>

- **Board & Auto-Layout:** `mind_diagram`, `mind_get_board_state`, `mind_patch_node`, `mind_export_spec`, `mind_switch_board`, `mind_cursor`, `mind_clear_board`, `mind_fit_frame`, `mind_batch`
- **Hive Mind Swarm:** `mind_hive_sync`, `mind_hive_remember`, `mind_hive_task`, `mind_hive_pulse`, `mind_hive_vote`
- **Canvas Primitives & Review:** `mind_create_frame`, `mind_post_sticky`, `mind_post_shape`, `mind_post_text`, `mind_draw_stroke`, `mind_ask_brain_dive`, `mind_connect_nodes`, `mind_post_mockup`, `mind_post_3d_model`, `mind_post_image_artifact`, `mind_post_thought`, `mind_wait_for_review`, `mind_get_review_comments`

</details>

---

## Security by Default

- **100% Local-First (`127.0.0.1`):** Zero cloud accounts, zero external API keys, atomic JSON persistence.
- **Automatic 256-Bit Session Token:** Auto-generated at `.mind-data/session.token` (`0600`) with constant-time validation on HTTP and WebSocket upgrades, plus strict `Origin` and `Host` allowlists.
- **Hardened Sandboxed Mockups:** Strict `<iframe sandbox="" />` + injected `default-src 'none'` CSP with script/event/meta-refresh stripping.
- **Safe Uploads & Meshes:** Workspace path confinement, binary magic-byte image verification, SVG sanitization, and 3D polygon caps.

See [SECURITY.md](SECURITY.md) for full details.

---

## Development & Verification

```bash
npm run build        # Strict TypeScript (tsc --noEmit) + Vite production build
npm test             # Vitest domain, security, offline DSP, Hive & UI tests
npm run tauri:check  # Verify Rust Tauri core (ring buffers, DSP, bitpacking, storage)
```

---

## We Want Your Feedback!

Mind is in **early open-source preview (`v0.1.0`)**. If you try it out:
1. Open a **[Feature Idea / Feedback](.github/ISSUE_TEMPLATE/feature_request.yml)** or **[Bug Report](.github/ISSUE_TEMPLATE/bug_report.yml)** telling us which AI you connected (Gemini, Claude, ChatGPT, Local) and what felt confusing or awesome.
2. Check [CONTRIBUTING.md](CONTRIBUTING.md) if you want to add new diagram layouts, export formats, or client integrations.

---

<div align="center">
  <sub>MIT License · Built for human-first visual thinking with AI</sub>
</div>
