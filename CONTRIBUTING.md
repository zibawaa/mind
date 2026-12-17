# Contributing to Mind

Thanks for helping make visual human + AI collaboration cleaner, faster, and more intuitive!

## Quick Dev Setup

```bash
git clone <your-repo-url>
cd Mind
npm install
```

Run Mind in two terminals:

```bash
# Terminal 1: Local MCP / WebSocket bridge (127.0.0.1:47821)
npm run bridge

# Terminal 2: Frontend app (http://localhost:1420)
npm run dev
```

Install the local agent skill so Gemini, Claude, ChatGPT/Codex, or any CLI agent can draw on your board:

```bash
npm run skill:install
```

## Before Opening a PR

Please run all local checks and verify zero errors:

```bash
npm run build      # Strict TypeScript (tsc --noEmit) + Vite production build
npm test           # Vitest unit, security, DSP & UI suite
npm run tauri:check # Rust Tauri crate check (if Rust is installed)
```

## Great First Contributions
- **New `mind_diagram` layout engines** (e.g., sequence diagrams, kanban columns, timeline strips)
- **3D model viewer presets & lighting improvements** (`src/components/Model3DViewer.tsx`)
- **Additional AI client setup presets** in `src/components/OnboardingGuide.tsx`
- **Export targets** (Mermaid, Excalidraw, Notion Markdown) in `src/domain/specCompiler.ts`
- **Accessibility & keyboard navigation polish**

## Engineering Guidelines
- Keep strict TypeScript discipline: discriminated unions, branded IDs, Zod schema parsing at all trust boundaries, no unsafe `as` casts.
- Never commit `.mind-data/` or personal machine paths.
- Keep the default Solo-AI board ultra-calm and uncluttered for first-time users.
