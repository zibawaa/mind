import React, { useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Copy,
  Eraser,
  Frame,
  Hand,
  LayoutTemplate,
  MessageSquarePlus,
  MousePointer2,
  PenTool,
  Shapes,
  Sparkles,
  StickyNote,
  Type,
  Users,
} from 'lucide-react';
import type { CanvasTool, TransportState } from '../domain/types';

export type GuideStepId = 'welcome' | 'connect' | 'tools' | 'review' | 'hive';
type ProviderChoice = 'gemini' | 'claude' | 'chatgpt' | 'cli';

export interface OnboardingGuideProps {
  readonly initialStep?: GuideStepId;
  readonly transport: TransportState;
  readonly hiveModeEnabled: boolean;
  readonly simulationActive: boolean;
  readonly onSetHiveMode: (enabled: boolean) => void;
  readonly onToggleSimulation: () => void;
  readonly onSelectTool: (tool: CanvasTool) => void;
  readonly onRetryConnect: () => void;
  readonly onOpenHiveCortex: () => void;
  readonly onClose: () => void;
}

const STEPS: readonly { readonly id: GuideStepId; readonly label: string }[] = [
  { id: 'welcome', label: '1. Start' },
  { id: 'connect', label: '2. Connect AI' },
  { id: 'tools', label: '3. Board Tools' },
  { id: 'review', label: '4. Review Loop' },
  { id: 'hive', label: '5. Hive Mind' },
];

const PROVIDER_GUIDES: Record<
  ProviderChoice,
  {
    readonly label: string;
    readonly badge: string;
    readonly note: string;
    readonly prompt: string;
  }
> = {
  gemini: {
    label: 'Gemini / Antigravity',
    badge: '1 LLM · Recommended',
    note: 'Run the two commands below once, then open a Gemini chat and paste the starter prompt.',
    prompt:
      'Use the mind-board skill to map my idea on Mind with 1 visual frame and 1 Brain-Dive question, then wait for my review before writing code.',
  },
  claude: {
    label: 'Claude Code / Desktop',
    badge: 'MCP Ready',
    note: 'Claude auto-discovers the installed mind-board skill and connects over MCP or CLI.',
    prompt:
      'Use the mind-board skill (as Claude) to sketch my product flow on Mind, drop a UI mockup, and pause with mind_wait_for_review for my feedback.',
  },
  chatgpt: {
    label: 'ChatGPT / Codex',
    badge: 'CLI / MCP',
    note: 'Point Codex or your ChatGPT agent at the mind-board skill — zero API keys needed.',
    prompt:
      'Use the mind-board skill (as ChatGPT) to draw our architecture on Mind using mind_diagram and ask me clarifying questions before coding.',
  },
  cli: {
    label: 'Any Local / Custom AI',
    badge: 'Zero-Setup CLI',
    note: 'Any agent that can run shell commands can draw directly onto Mind via cli.mjs.',
    prompt:
      'Run `node mcp-server/cli.mjs mind_get_board_state` to read my Mind board, then use `mind_diagram` to lay out our plan.',
  },
};

const TOOL_CARDS: readonly {
  readonly tool: CanvasTool;
  readonly shortcut: string;
  readonly name: string;
  readonly desc: string;
  readonly icon: React.ReactNode;
}[] = [
  {
    tool: 'select',
    shortcut: 'V',
    name: 'Select & Move',
    desc: 'Click cards to move. Drag a Frame to move everything inside it. Shift+Drag selects many.',
    icon: <MousePointer2 size={16} />,
  },
  {
    tool: 'pan',
    shortcut: 'H',
    name: 'Move Canvas',
    desc: 'Drag anywhere to pan the infinite board, or scroll your mouse wheel to zoom in & out.',
    icon: <Hand size={16} />,
  },
  {
    tool: 'sticky',
    shortcut: 'N',
    name: 'Sticky Note',
    desc: 'Click anywhere on the board to drop a colored idea card. Double-click any note to edit.',
    icon: <StickyNote size={16} />,
  },
  {
    tool: 'shape',
    shortcut: 'S',
    name: 'Flow Shapes',
    desc: 'Boxes, pills, diamonds, circles & hexagons for user flows and app architecture.',
    icon: <Shapes size={16} />,
  },
  {
    tool: 'connect',
    shortcut: 'A',
    name: 'Connect Arrows',
    desc: 'Hover any card and drag from a glowing cyan dot to connect it smoothly to another card.',
    icon: <ArrowUpRight size={16} />,
  },
  {
    tool: 'text',
    shortcut: 'T',
    name: 'Headings & Text',
    desc: 'Place clean section titles or freeform notes directly onto the canvas.',
    icon: <Type size={16} />,
  },
  {
    tool: 'draw',
    shortcut: 'P',
    name: 'Pen & Highlighter',
    desc: 'Sketch rough wireframes or circle areas by hand. Switch to Eraser (E) to clear ink.',
    icon: <PenTool size={16} />,
  },
  {
    tool: 'eraser',
    shortcut: 'E',
    name: 'Ink Eraser',
    desc: 'Click any freehand ink stroke to erase it cleanly without touching your cards.',
    icon: <Eraser size={16} />,
  },
  {
    tool: 'frame',
    shortcut: 'Frame',
    name: 'Section Frame',
    desc: 'Group related stickies, shapes, and AI mockups into one tidy draggable zone.',
    icon: <Frame size={16} />,
  },
  {
    tool: 'comment',
    shortcut: 'C',
    name: 'Pin Feedback',
    desc: 'Click any mockup or card to pin an exact comment your AI reads immediately.',
    icon: <MessageSquarePlus size={16} />,
  },
];

const INSTALL_CMD = 'node skill/install.mjs';
const BRIDGE_CMD = 'npm run bridge';

export const OnboardingGuide: React.FC<OnboardingGuideProps> = ({
  initialStep = 'welcome',
  transport,
  hiveModeEnabled,
  simulationActive,
  onSetHiveMode,
  onToggleSimulation,
  onSelectTool,
  onRetryConnect,
  onOpenHiveCortex,
  onClose,
}) => {
  const [step, setStep] = useState<GuideStepId>(initialStep);
  const [provider, setProvider] = useState<ProviderChoice>('gemini');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pickedTool, setPickedTool] = useState<CanvasTool | null>(null);

  const stepIndex = STEPS.findIndex((s) => s.id === step);
  const isConnected = transport.status === 'connected';
  const activeGuide = PROVIDER_GUIDES[provider];

  const copyText = (id: string, text: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(text);
      }
    } catch {
      // Fallback safely in restricted contexts
    }
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
  };

  const goNext = () => {
    const next = STEPS[stepIndex + 1];
    if (next) setStep(next.id);
    else onClose();
  };

  const goPrev = () => {
    const prev = STEPS[stepIndex - 1];
    if (prev) setStep(prev.id);
  };

  return (
    <div
      className="mind-guide-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Mind Getting Started Guide"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="mind-guide-modal">
        {/* Clean Step Progress Header */}
        <div className="mind-guide-header">
          <div className="mind-guide-brand">
            <span className="mind-core-dot" />
            <strong>Welcome to Mind</strong>
          </div>
          <div className="mind-guide-steps" role="tablist" aria-label="Guide steps">
            {STEPS.map((s) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={step === s.id}
                className={`mind-guide-step-pill ${step === s.id ? 'active' : ''}`}
                onClick={() => setStep(s.id)}
              >
                {s.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="mind-icon-close"
            onClick={onClose}
            aria-label="Close getting started guide"
          >
            ×
          </button>
        </div>

        {/* Step Body */}
        <div className="mind-guide-body">
          {/* STEP 1: WELCOME + SOLO VS HIVE CHOICE */}
          {step === 'welcome' && (
            <div className="mind-guide-pane">
              <h1 className="mind-guide-title">Think visually with your AI before building.</h1>
              <p className="mind-guide-lead">
                Mind is a simple 2D infinite whiteboard where you and your AI sketch ideas, answer
                quick questions, and review mockups together — no cluttered menus required.
              </p>

              <div className="mind-guide-choice-grid" role="radiogroup" aria-label="Choose workspace mode">
                <button
                  type="button"
                  role="radio"
                  aria-checked={!hiveModeEnabled}
                  className={`mind-guide-choice-card ${!hiveModeEnabled ? 'selected' : ''}`}
                  onClick={() => onSetHiveMode(false)}
                >
                  <div className="mind-guide-choice-head">
                    <Sparkles size={18} />
                    <span className="mind-guide-choice-badge">Recommended for 1 AI</span>
                  </div>
                  <h3>Solo AI Workspace</h3>
                  <p>
                    Best if you use just one AI like <strong>Gemini</strong>, <strong>Claude</strong>, or{' '}
                    <strong>ChatGPT</strong>. Ultra-clean 2D board with zero extra panels.
                  </p>
                </button>

                <button
                  type="button"
                  role="radio"
                  aria-checked={hiveModeEnabled}
                  className={`mind-guide-choice-card hive ${hiveModeEnabled ? 'selected' : ''}`}
                  onClick={() => onSetHiveMode(true)}
                >
                  <div className="mind-guide-choice-head">
                    <Users size={18} />
                    <span className="mind-guide-choice-badge hive">Optional · Multi-LLM</span>
                  </div>
                  <h3>Hive Mind Mode</h3>
                  <p>
                    Turn this on when connecting <strong>2+ AIs</strong> together — unlocks shared
                    Hive Memory, task claiming, consensus votes, and live synaptic beams.
                  </p>
                </button>
              </div>

              <p className="mind-guide-footnote">
                You can flip <strong>Hive Mind</strong> On or Off anytime from the top bar.
              </p>
            </div>
          )}

          {/* STEP 2: HAND-HOLDING AI CONNECTION WIZARD */}
          {step === 'connect' && (
            <div className="mind-guide-pane">
              <div className="mind-guide-conn-banner-row">
                <div>
                  <h1 className="mind-guide-title">Connect your AI in 3 easy steps</h1>
                  <p className="mind-guide-lead">
                    Zero API keys or cloud sign-in — everything runs privately on your computer.
                  </p>
                </div>
                <div className={`mind-guide-live-status ${isConnected ? 'online' : 'offline'}`}>
                  <span className="mind-status-dot" />
                  <span>{isConnected ? 'Bridge Connected!' : 'Not Connected Yet'}</span>
                  {!isConnected && (
                    <button type="button" className="mind-link-btn" onClick={onRetryConnect}>
                      Check now
                    </button>
                  )}
                </div>
              </div>

              {/* Pick your AI */}
              <div className="mind-guide-provider-tabs" role="tablist" aria-label="Choose your AI assistant">
                {(Object.keys(PROVIDER_GUIDES) as ProviderChoice[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={provider === key}
                    className={`mind-guide-provider-btn ${provider === key ? 'active' : ''}`}
                    onClick={() => setProvider(key)}
                  >
                    <strong>{PROVIDER_GUIDES[key].label}</strong>
                    <span>{PROVIDER_GUIDES[key].badge}</span>
                  </button>
                ))}
              </div>

              <p className="mind-guide-provider-note">{activeGuide.note}</p>

              {/* Step A, B, C Copyable Cards */}
              <div className="mind-guide-checklist">
                <div className="mind-guide-check-card">
                  <div className="mind-guide-check-top">
                    <span className="mind-guide-num">A</span>
                    <strong>Install the Mind skill (one time in PowerShell)</strong>
                    <button
                      type="button"
                      className="mind-guide-copy-btn"
                      onClick={() => copyText('install', INSTALL_CMD)}
                    >
                      {copiedId === 'install' ? <Check size={13} /> : <Copy size={13} />}
                      {copiedId === 'install' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <pre className="mind-guide-code">{INSTALL_CMD}</pre>
                </div>

                <div className="mind-guide-check-card">
                  <div className="mind-guide-check-top">
                    <span className="mind-guide-num">B</span>
                    <strong>Start the local AI bridge (leave this terminal open)</strong>
                    <button
                      type="button"
                      className="mind-guide-copy-btn"
                      onClick={() => copyText('bridge', BRIDGE_CMD)}
                    >
                      {copiedId === 'bridge' ? <Check size={13} /> : <Copy size={13} />}
                      {copiedId === 'bridge' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <pre className="mind-guide-code">{BRIDGE_CMD}</pre>
                </div>

                <div className="mind-guide-check-card highlight">
                  <div className="mind-guide-check-top">
                    <span className="mind-guide-num">C</span>
                    <strong>Paste this prompt into {activeGuide.label}</strong>
                    <button
                      type="button"
                      className="mind-guide-copy-btn"
                      onClick={() => copyText('prompt', activeGuide.prompt)}
                    >
                      {copiedId === 'prompt' ? <Check size={13} /> : <Copy size={13} />}
                      {copiedId === 'prompt' ? 'Copied' : 'Copy Prompt'}
                    </button>
                  </div>
                  <p className="mind-guide-prompt-text">“{activeGuide.prompt}”</p>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: INTERACTIVE ALL-TOOLS TOUR */}
          {step === 'tools' && (
            <div className="mind-guide-pane">
              <h1 className="mind-guide-title">Every tool on the left rail, explained simply</h1>
              <p className="mind-guide-lead">
                Click any tool below to select it right now — plus you can drag-and-drop images
                (.PNG, .JPG, .SVG), notes (.MD), or 3D files directly onto the board.
              </p>

              <div className="mind-guide-tools-grid">
                {TOOL_CARDS.map((t) => (
                  <button
                    key={t.tool}
                    type="button"
                    className={`mind-guide-tool-card ${pickedTool === t.tool ? 'active' : ''}`}
                    onClick={() => {
                      setPickedTool(t.tool);
                      onSelectTool(t.tool);
                    }}
                  >
                    <div className="mind-guide-tool-head">
                      <span className="mind-guide-tool-icon">{t.icon}</span>
                      <strong>{t.name}</strong>
                      <span className="mind-cmd-kbd">{t.shortcut}</span>
                    </div>
                    <p>{t.desc}</p>
                  </button>
                ))}
              </div>

              <div className="mind-guide-extra-tip">
                <LayoutTemplate size={15} />
                <span>
                  Use the <strong>Insert (+)</strong> button on the left rail to drop AI Brain-Dive
                  Questions, Live UI Mockups, Localhost Apps, or Images anytime.
                </span>
              </div>
            </div>
          )}

          {/* STEP 4: SIMPLE REVIEW & PIN LOOP */}
          {step === 'review' && (
            <div className="mind-guide-pane">
              <h1 className="mind-guide-title">How you guide your AI without writing essays</h1>
              <p className="mind-guide-lead">
                Instead of long back-and-forth chat messages, point right at the screen so your AI
                knows exactly what you mean.
              </p>

              <div className="mind-guide-loop-grid">
                <div className="mind-guide-loop-card">
                  <span className="mind-guide-loop-num">1</span>
                  <h3>AI Posts &amp; Pauses</h3>
                  <p>
                    Your AI drops a <strong>Brain-Dive Question</strong> or a <strong>UI Mockup</strong>{' '}
                    with a glowing amber <em>Waiting</em> badge and pauses automatically.
                  </p>
                </div>
                <div className="mind-guide-loop-card">
                  <span className="mind-guide-loop-num">2</span>
                  <h3>Click to Pin Feedback</h3>
                  <p>
                    Click <strong>Review →</strong> on any mockup, click the exact spot you want
                    changed to drop a numbered pin, and type (or click <strong>Mic</strong> to speak)
                    your note.
                  </p>
                </div>
                <div className="mind-guide-loop-card">
                  <span className="mind-guide-loop-num">3</span>
                  <h3>Approve &amp; Build</h3>
                  <p>
                    Click <strong>Request Changes</strong> to iterate with side-by-side diffs, or{' '}
                    <strong>Approve &amp; Resume</strong> so your AI writes the real code!
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* STEP 5: HIVE MIND OPT-IN SWITCH */}
          {step === 'hive' && (
            <div className="mind-guide-pane">
              <h1 className="mind-guide-title">Hive Mind Mode (Turn On Whenever You Want)</h1>
              <p className="mind-guide-lead">
                Have only one AI (like Gemini)? Leave Hive Mind <strong>Off</strong> for a super
                calm 2D board. Want multiple AIs thinking together as one collective brain? Flip it{' '}
                <strong>On</strong> below!
              </p>

              <div className="mind-guide-hive-toggle-box">
                <div className="mind-guide-hive-toggle-info">
                  <div className="mind-hive-title-wrap">
                    <span className="mind-hive-hex-dot" aria-hidden="true" />
                    <h3>Hive Mind Collective</h3>
                  </div>
                  <p>
                    Enables shared <strong>Hive Memory</strong> axioms, atomic{' '}
                    <strong>Swarm Tasks</strong> so AIs never duplicate work, live{' '}
                    <strong>Synaptic Beams</strong>, and <strong>Consensus Voting</strong>.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={hiveModeEnabled}
                  aria-label="Toggle Hive Mind Mode"
                  className={`mind-hive-switch ${hiveModeEnabled ? 'on' : 'off'}`}
                  onClick={() => onSetHiveMode(!hiveModeEnabled)}
                >
                  <span className="mind-hive-switch-thumb" />
                  <span className="mind-hive-switch-label">{hiveModeEnabled ? 'ON' : 'OFF'}</span>
                </button>
              </div>

              <div className="mind-guide-hive-actions">
                <button
                  type="button"
                  className="mind-hud-pill"
                  onClick={() => {
                    if (!hiveModeEnabled) onSetHiveMode(true);
                    onToggleSimulation();
                  }}
                >
                  {simulationActive ? 'Stop 4-AI Live Preview' : 'Preview 4 AIs Working Together'}
                </button>
                {hiveModeEnabled && (
                  <button
                    type="button"
                    className="mind-hive-pill"
                    onClick={() => {
                      onOpenHiveCortex();
                      onClose();
                    }}
                  >
                    Open Hive Cortex →
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Clean Footer Nav */}
        <div className="mind-guide-footer">
          <button type="button" className="mind-quiet-delete-link" onClick={onClose}>
            Skip for now
          </button>
          <div className="mind-guide-footer-btns">
            {stepIndex > 0 && (
              <button type="button" className="mind-hud-pill" onClick={goPrev}>
                ← Back
              </button>
            )}
            <button type="button" className="mind-primary-btn" onClick={goNext}>
              {stepIndex < STEPS.length - 1 ? 'Next →' : 'Start Using Mind →'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
