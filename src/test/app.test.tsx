import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../App';
import { createSeedBoard } from '../domain/seedBoard';
import { asClusterId, asNodeId, asTimestampMs, type BoardDocument } from '../domain/types';

describe('Mind Miro Board, Brain-Dive Probes, 3D Studio, Orbit & Virtualization', () => {
  it('renders explicit loading, empty, error, and partial states with recovery controls', () => {
    const emptyBoard: BoardDocument = {
      version: 1,
      boardId: 'empty',
      name: 'Empty',
      nodes: [],
      edges: [],
      comments: [],
      strokes: [],
    };

    const r1 = render(
      <App initialBoard={emptyBoard} initialLoadState={{ status: 'loading' }} disableAutoBridge />,
    );
    expect(screen.getByText(/Loading Mind Constellation/i)).toBeInTheDocument();
    r1.unmount();

    const r2 = render(
      <App
        initialBoard={createSeedBoard()}
        initialLoadState={{ status: 'partial', warnings: ['Recovered local cache'] }}
        disableAutoBridge
      />,
    );
    expect(screen.getByText(/Recovered local cache/i)).toBeInTheDocument();
    r2.unmount();

    const r3 = render(
      <App
        initialBoard={emptyBoard}
        initialLoadState={{ status: 'error', message: 'Disk read failed' }}
        disableAutoBridge
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Disk read failed');
    expect(screen.getByRole('button', { name: /Recover with Default Board/i })).toBeInTheDocument();
    r3.unmount();

    render(
      <App initialBoard={emptyBoard} initialLoadState={{ status: 'empty' }} disableAutoBridge />,
    );
    expect(screen.getByText(/Your Mind board is empty/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Load Starter Constellation/i }));
    expect(screen.getByText(/1\. Brain Dump & Deep Dive/i)).toBeInTheDocument();
    expect(screen.getByText(/Diegetic Combat HUD — v1 Mockup/i)).toBeInTheDocument();
  });

  it('supports Miro tools, Brain-Dive question answering, 3D model studio, and Orbit 3D Customize', () => {
    render(<App initialBoard={createSeedBoard()} disableAutoBridge />);

    // Default Board mode shows Frames, Stickies, Flowchart Shapes, Brain-Dive Question, Mockup & 3D Model
    expect(screen.getByText(/1\. Brain Dump & Deep Dive/i)).toBeInTheDocument();
    expect(screen.getByText(/2\. User Flow & Systems/i)).toBeInTheDocument();
    expect(screen.getByText(/Reactor Core Exposed\?/i)).toBeInTheDocument();
    expect(screen.getByText(/Sentinel Mech — v2 3D Model/i)).toBeInTheDocument();

    // Verify 3 items initially await user input (Question + HUD Mockup + 3D Mech)
    expect(screen.getByRole('button', { name: /3 awaiting review/i })).toBeInTheDocument();

    // Answer the interactive AI Brain-Dive Question Card directly on the canvas
    fireEvent.click(screen.getByRole('button', { name: /Heavy tactical mech weight/i }));
    expect(screen.getByRole('button', { name: /2 awaiting review/i })).toBeInTheDocument();

    // Place a new Sticky Note using the left Miro tool rail
    fireEvent.click(screen.getByRole('button', { name: /Sticky Note \(N\)/i }));
    const boardStage = screen.getByRole('application', {
      name: /Mind infinite collaborative Miro whiteboard/i,
    });
    fireEvent.pointerDown(boardStage, { clientX: 400, clientY: 300, button: 0 });
    expect(screen.getByDisplayValue(/Double-click to type an idea/i)).toBeInTheDocument();

    // Open the 3D Sentinel Mech Model in the Review Studio, pin a comment, and Approve
    fireEvent.click(screen.getByRole('button', { name: /Inspect 3D/i }));
    expect(
      screen.getByRole('application', { name: /Interactive 3D model turntable viewer/i }),
    ).toBeInTheDocument();
    const textarea = screen.getByLabelText('Review comment text');
    fireEvent.change(textarea, { target: { value: 'Pauldron bevel looks awesome from 3/4 view' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pin Comment' }));
    expect(screen.getByText('Pauldron bevel looks awesome from 3/4 view')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Approve & Resume Agent/i }));
    expect(screen.getByText(/Approved — Agent Resumed/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /1 awaiting review/i })).toBeInTheDocument();

    // Toggle Demo Multi-LLM Cursors and verify Claude, ChatGPT & Gemini cursors & presence bar appear
    fireEvent.click(
      screen.getByRole('button', { name: /Insert AI Mockup, 3D Model, Image or Probe/i }),
    );
    fireEvent.click(screen.getByRole('button', { name: /Preview Multi-LLM Cursors/i }));
    expect(screen.getByLabelText(/Claude · Architect cursor/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/ChatGPT · UI cursor/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Gemini · 3D cursor/i)).toBeInTheDocument();

    // Close Studio and switch to Experimental 3D Constellation via the quiet More menu to test Customize drawer
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: /More workspace options/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Experimental: 3D Constellation/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Customize' }));
    expect(screen.getByRole('heading', { name: 'Customize' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Fast' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reset to default' }));
  });

  it('virtualizes large datasets (>100 nodes) so DOM renders only a bounded window', async () => {
    const now = asTimestampMs(Date.now());
    const manyNodes = Array.from({ length: 160 }, (_, i) => ({
      id: asNodeId(`bulk-${i}`),
      kind: 'thought_card' as const,
      title: `Constellation Node #${i + 1}`,
      content: 'Indexed note',
      clusterId: asClusterId('memory'),
      position: { x: (i % 16) * 40, y: Math.floor(i / 16) * 40 },
      radius: 8,
      createdBy: 'prompter' as const,
      createdAt: now,
      updatedAt: now,
      tags: ['bulk'],
    }));

    const largeBoard: BoardDocument = {
      version: 1,
      boardId: 'large',
      name: 'Large Board',
      nodes: manyNodes,
      edges: [],
      comments: [],
      strokes: [],
    };

    render(<App initialBoard={largeBoard} disableAutoBridge />);
    fireEvent.click(screen.getByRole('button', { name: /More workspace options/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /All Board Items \(Nodes\)/i }));

    const renderedRows = screen.getAllByRole('option');
    expect(renderedRows.length).toBeGreaterThan(0);
    expect(renderedRows.length).toBeLessThan(40);

    const search = screen.getByLabelText('Filter canvas nodes');
    fireEvent.change(search, { target: { value: 'Node #155' } });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 130));
    });
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.getByText('Constellation Node #155')).toBeInTheDocument();
  });

  it('supports Ctrl+K Command Palette, Multi-Board Project Switcher, and Revision History Diff', () => {
    const seed = createSeedBoard();
    const withHistory: BoardDocument = {
      ...seed,
      nodes: seed.nodes.map((n) =>
        n.kind === 'mockup_artifact'
          ? {
              ...n,
              revision: 2,
              history: [
                {
                  revision: 1,
                  mockupHtml: '<div>Earlier v1 layout</div>',
                  designNotes: 'Initial v1 draft',
                  savedAt: Date.now() - 60_000,
                },
              ],
            }
          : n,
      ),
    };

    render(<App initialBoard={withHistory} disableAutoBridge />);

    // 1. Open Ctrl+K Command Palette, search for SPEC export, and execute
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const paletteInput = screen.getByLabelText(/Search Mind commands and board items/i);
    expect(paletteInput).toBeInTheDocument();
    fireEvent.change(paletteInput, { target: { value: 'SPEC.md' } });
    fireEvent.click(screen.getByRole('option', { name: /Export Executable SPEC\.md/i }));
    expect(screen.getByText(/Exported executable SPEC\.md/i)).toBeInTheDocument();

    // 2. Open Review Studio on the mockup with history and toggle Side-by-Side Compare Diff
    const reviewButtons = screen.getAllByRole('button', { name: /Review →/i });
    fireEvent.click(reviewButtons[0]!);
    expect(screen.getByRole('tab', { name: 'v1' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Current (v2)' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Compare Diff' }));
    expect(screen.getByLabelText(/Side-by-side revision comparison/i)).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });

    // 3. Open Multi-Board Project Switcher and create a new board
    fireEvent.click(screen.getByRole('button', { name: /Sentinel — Mind Collaborative Board/i }));
    const boardInput = screen.getByLabelText('New board name');
    fireEvent.change(boardInput, { target: { value: 'Texting App' } });
    fireEvent.click(screen.getByRole('button', { name: '+ New' }));
    expect(screen.getByText(/Your Mind board is empty/i)).toBeInTheDocument();
    expect(screen.getByText(/Switched to board "Texting App"/i)).toBeInTheDocument();
  });

  it('supports turning Hive Mind on, Cortex directives, swarm tasks, collective memory, and 4-LLM live simulation', () => {
    render(<App initialBoard={createSeedBoard()} initialHiveMode={false} disableAutoBridge />);

    // Default Solo AI mode hides Hive Cortex clutter until user explicitly turns Hive Mind ON
    expect(screen.queryByRole('button', { name: /Open Hive Mind Cortex/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: /Hive Mind: Off/i }));
    expect(screen.getByRole('switch', { name: /Hive Mind: On/i })).toBeInTheDocument();

    // Open Hive Mind Cortex panel
    fireEvent.click(screen.getByRole('button', { name: /Open Hive Mind Cortex/i }));
    expect(screen.getByRole('heading', { name: 'Hive Cortex' })).toBeInTheDocument();

    // Broadcast a new shared directive to all connected LLMs
    const goalInput = screen.getByLabelText(/SHARED HIVE DIRECTIVE/i);
    fireEvent.change(goalInput, { target: { value: 'Converge on final mech silhouette and HUD' } });
    fireEvent.click(screen.getByRole('button', { name: 'Broadcast' }));
    expect(screen.getByText(/Converge on final mech silhouette and HUD/i)).toBeInTheDocument();

    // Add a new Swarm Task on the Tasks tab
    fireEvent.click(screen.getByRole('tab', { name: /Swarm/i }));
    fireEvent.change(screen.getByLabelText('New swarm task title'), {
      target: { value: 'Verify 60fps shader pass' },
    });
    fireEvent.click(screen.getByRole('button', { name: '+ Add' }));
    expect(screen.getByText('Verify 60fps shader pass')).toBeInTheDocument();

    // Pin a shared Collective Memory axiom on the Memory tab
    fireEvent.click(screen.getByRole('tab', { name: /Memory/i }));
    fireEvent.change(screen.getByLabelText('New collective memory axiom'), {
      target: { value: 'All mockups must pass strict CSP' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Pin' }));
    expect(screen.getByText('All mockups must pass strict CSP')).toBeInTheDocument();

    // Activate 4-LLM Live Hive Simulation (Claude, ChatGPT, Gemini, DeepSeek)
    fireEvent.click(screen.getByRole('button', { name: /Simulate Hive/i }));
    expect(screen.getByLabelText(/Claude · Architect cursor/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/ChatGPT · UI cursor/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Gemini · 3D cursor/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/DeepSeek · Critic cursor/i)).toBeInTheDocument();
  });

  it('guides beginners step-by-step to connect 1 LLM (Gemini), explore all tools, and toggle Hive Mind', () => {
    render(
      <App
        initialBoard={createSeedBoard()}
        initialHiveMode={false}
        showGuideInitially
        disableAutoBridge
      />,
    );

    // Step 1: Welcome + Solo AI default
    const guideDialog = screen.getByRole('dialog', { name: /Mind Getting Started Guide/i });
    expect(guideDialog).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Solo AI Workspace/i })).toHaveAttribute('aria-checked', 'true');

    // Step 2: Connect AI hand-holding (Gemini selected by default, switchable to Claude)
    fireEvent.click(screen.getByRole('button', { name: /Next →/i }));
    expect(screen.getByText(/Connect your AI in 3 easy steps/i)).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Gemini \/ Antigravity/i })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('tab', { name: /Claude Code \/ Desktop/i }));
    expect(screen.getByText(/Paste this prompt into Claude Code \/ Desktop/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Copy Prompt/i }));
    expect(screen.getByRole('button', { name: /Copied/i })).toBeInTheDocument();

    // Step 3: Interactive Board Tools tour activates selected tool live on the canvas
    fireEvent.click(screen.getByRole('button', { name: /Next →/i }));
    expect(screen.getByText(/Every tool on the left rail, explained simply/i)).toBeInTheDocument();
    fireEvent.click(within(guideDialog).getByRole('button', { name: /Sticky Note/i }));
    expect(screen.getByText(/Click anywhere on the board to drop a sticky note/i)).toBeInTheDocument();

    // Step 4: Review loop
    fireEvent.click(screen.getByRole('button', { name: /Next →/i }));
    expect(screen.getByText(/How you guide your AI without writing essays/i)).toBeInTheDocument();

    // Step 5: Opt-in Hive Mind switch inside guide
    fireEvent.click(screen.getByRole('button', { name: /Next →/i }));
    const hiveSwitch = screen.getByRole('switch', { name: /Toggle Hive Mind Mode/i });
    expect(hiveSwitch).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(hiveSwitch);
    expect(hiveSwitch).toHaveAttribute('aria-checked', 'true');

    // Finish closes guide and leaves user cleanly on 2D board
    fireEvent.click(screen.getByRole('button', { name: /Start Using Mind →/i }));
    expect(screen.queryByRole('dialog', { name: /Mind Getting Started Guide/i })).not.toBeInTheDocument();
  });
});
