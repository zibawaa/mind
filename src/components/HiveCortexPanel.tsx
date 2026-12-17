import React, { useMemo, useState } from 'react';
import {
  AGENT_PROVIDER_STYLES,
  type AgentPresence,
  type HiveMemoryFact,
  type HivePhase,
  type HivePulseKind,
  type HiveRole,
  type HiveState,
  type HiveTask,
  type NodeId,
} from '../domain/types';

export interface HiveCortexPanelProps {
  readonly hive: HiveState;
  readonly agents: readonly AgentPresence[];
  readonly simulationActive: boolean;
  readonly onToggleSimulation: () => void;
  readonly onBroadcastDirective: (goal: string, phase: HivePhase) => void;
  readonly onChangePhase: (phase: HivePhase) => void;
  readonly onAddMemory: (fact: string) => void;
  readonly onUpvoteMemory: (factId: string) => void;
  readonly onRemoveMemory: (factId: string) => void;
  readonly onAddTask: (title: string, role: HiveRole) => void;
  readonly onToggleTaskStatus: (task: HiveTask) => void;
  readonly onSendPulse: (toTarget: string, kind: HivePulseKind, message: string) => void;
  readonly onFocusNode: (nodeId: NodeId) => void;
  readonly onFollowAgent: (agent: AgentPresence) => void;
  readonly onClose: () => void;
}

const PHASES: readonly { readonly id: HivePhase; readonly label: string }[] = [
  { id: 'diverging', label: 'Diverge' },
  { id: 'critiquing', label: 'Critique' },
  { id: 'converging', label: 'Converge' },
  { id: 'locked', label: 'Lock' },
];

const ROLES: readonly HiveRole[] = ['architect', 'designer', '3d', 'critic', 'builder', 'research'];

function providerColor(provider: string): string {
  if (provider === 'prompter') return '#ffffff';
  const style = AGENT_PROVIDER_STYLES[provider as keyof typeof AGENT_PROVIDER_STYLES];
  return style ? style.color : '#67e8f9';
}

export const HiveCortexPanel: React.FC<HiveCortexPanelProps> = ({
  hive,
  agents,
  simulationActive,
  onToggleSimulation,
  onBroadcastDirective,
  onChangePhase,
  onAddMemory,
  onUpvoteMemory,
  onRemoveMemory,
  onAddTask,
  onToggleTaskStatus,
  onSendPulse,
  onFocusNode,
  onFollowAgent,
  onClose,
}) => {
  const [tab, setTab] = useState<'stream' | 'tasks' | 'memory'>('stream');
  const [goalDraft, setGoalDraft] = useState(hive.goal);
  const [pulseTarget, setPulseTarget] = useState('hive');
  const [pulseDraft, setPulseDraft] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskRole, setTaskRole] = useState<HiveRole>('architect');
  const [memoryDraft, setMemoryDraft] = useState('');

  const consensusStats = useMemo(() => {
    const endorse = hive.votes.filter((v) => v.stance === 'endorse').length;
    const challenge = hive.votes.filter((v) => v.stance === 'challenge').length;
    const total = endorse + challenge;
    const pct = total === 0 ? 100 : Math.round((endorse / total) * 100);
    return { endorse, challenge, total, pct };
  }, [hive.votes]);

  const openCount = useMemo(
    () => hive.tasks.filter((t) => t.status === 'open' || t.status === 'claimed').length,
    [hive.tasks],
  );

  const handleDirectiveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = goalDraft.trim();
    if (!trimmed) return;
    onBroadcastDirective(trimmed, hive.phase);
  };

  const handlePulseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = pulseDraft.trim();
    if (!trimmed) return;
    onSendPulse(pulseTarget, pulseTarget === 'hive' ? 'directive' : 'handoff', trimmed);
    setPulseDraft('');
  };

  const handleTaskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = taskTitle.trim();
    if (!trimmed) return;
    onAddTask(trimmed, taskRole);
    setTaskTitle('');
  };

  const handleMemorySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = memoryDraft.trim();
    if (!trimmed) return;
    onAddMemory(trimmed);
    setMemoryDraft('');
  };

  return (
    <aside className="mind-hive-panel" aria-label="Mind Hive Cortex">
      <div className="mind-panel-header">
        <div className="mind-hive-title-wrap">
          <span className="mind-hive-hex-dot" aria-hidden="true" />
          <div>
            <h2>Hive Cortex</h2>
            <span className="mind-hive-sub">
              {agents.length > 0 ? `${agents.length} LLMs linked` : 'Collective ready'} · {consensusStats.pct}% aligned
            </span>
          </div>
        </div>
        <div className="mind-hive-head-actions">
          <button
            type="button"
            className={`mind-stage-pill ${simulationActive ? 'active' : ''}`}
            onClick={onToggleSimulation}
            title="Watch Claude, ChatGPT, Gemini & DeepSeek think, claim tasks, and fire synaptic beams live"
          >
            {simulationActive ? '● Hive Live' : 'Simulate Hive'}
          </button>
          <button
            type="button"
            className="mind-icon-close"
            onClick={onClose}
            aria-label="Close Hive Cortex"
          >
            ×
          </button>
        </div>
      </div>

      {/* Connected Multi-LLM Swarm Nodes */}
      {agents.length > 0 && (
        <div className="mind-hive-roster" aria-label="Connected Hive LLMs">
          {agents.map((a) => (
            <button
              key={a.id}
              type="button"
              className="mind-hive-agent-chip"
              style={{ borderColor: `${a.color}88` }}
              onClick={() => onFollowAgent(a)}
              title={`${a.name} (${a.role ?? a.provider}): ${a.action}`}
            >
              <span className="mind-presence-dot" style={{ backgroundColor: a.color }} />
              <span className="mind-hive-agent-name">{a.name}</span>
              {a.role && <span className="mind-hive-role-tag">{a.role}</span>}
            </button>
          ))}
        </div>
      )}

      {/* Hive Phase Switcher + Consensus Meter */}
      <div className="mind-hive-phase-row" role="radiogroup" aria-label="Hive thinking phase">
        {PHASES.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={hive.phase === p.id}
            className={`mind-hive-phase-btn ${hive.phase === p.id ? 'active' : ''}`}
            onClick={() => onChangePhase(p.id)}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="mind-hive-consensus-bar" aria-label={`Hive consensus ${consensusStats.pct}%`}>
        <div className="mind-hive-consensus-fill" style={{ width: `${consensusStats.pct}%` }} />
        <span>
          Consensus: {consensusStats.endorse} endorse · {consensusStats.challenge} challenge
        </span>
      </div>

      {/* Shared Queen Directive Broadcaster */}
      <form className="mind-hive-directive-box" onSubmit={handleDirectiveSubmit}>
        <label htmlFor="mind-hive-goal-input">SHARED HIVE DIRECTIVE</label>
        <div className="mind-hive-directive-row">
          <input
            id="mind-hive-goal-input"
            type="text"
            value={goalDraft}
            onChange={(e) => setGoalDraft(e.target.value)}
            placeholder="Broadcast shared mission to all connected LLMs..."
          />
          <button type="submit" className="mind-mini-send-btn">
            Broadcast
          </button>
        </div>
      </form>

      {/* 3 Compact Cortex Tabs */}
      <div className="mind-hive-tabs" role="tablist" aria-label="Hive Cortex views">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'stream'}
          className={`mind-hive-tab ${tab === 'stream' ? 'active' : ''}`}
          onClick={() => setTab('stream')}
        >
          Synapses ({hive.pulses.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'tasks'}
          className={`mind-hive-tab ${tab === 'tasks' ? 'active' : ''}`}
          onClick={() => setTab('tasks')}
        >
          Swarm ({openCount}/{hive.tasks.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'memory'}
          className={`mind-hive-tab ${tab === 'memory' ? 'active' : ''}`}
          onClick={() => setTab('memory')}
        >
          Memory ({hive.memory.length})
        </button>
      </div>

      {/* TAB 1: SYNAPTIC THOUGHT STREAM */}
      {tab === 'stream' && (
        <div className="mind-hive-body">
          <ul className="mind-hive-stream" aria-label="Live synaptic stream">
            {hive.pulses.length === 0 ? (
              <li className="mind-empty-inline">
                No synaptic pulses yet. Click <strong>Simulate Hive</strong> or broadcast a directive.
              </li>
            ) : (
              hive.pulses.map((p) => (
                <li key={p.id} className={`mind-hive-pulse-item kind-${p.kind}`}>
                  <div className="mind-hive-pulse-head">
                    <span className="mind-hive-pulse-from">
                      <span
                        className="mind-presence-dot"
                        style={{ backgroundColor: providerColor(p.fromProvider) }}
                      />
                      <strong>{p.fromName}</strong>
                      <span className="mind-hive-arrow">→</span>
                      <span>@{p.toTarget}</span>
                    </span>
                    <span className={`mind-hive-kind-badge kind-${p.kind}`}>{p.kind}</span>
                  </div>
                  <p className="mind-hive-pulse-msg">{p.message}</p>
                  {p.nodeId && (
                    <button
                      type="button"
                      className="mind-link-btn"
                      onClick={() => onFocusNode(p.nodeId!)}
                    >
                      Jump to node ↗
                    </button>
                  )}
                </li>
              ))
            )}
          </ul>

          <form className="mind-hive-inline-form" onSubmit={handlePulseSubmit}>
            <select
              aria-label="Synaptic pulse target"
              value={pulseTarget}
              onChange={(e) => setPulseTarget(e.target.value)}
            >
              <option value="hive">@hive</option>
              <option value="claude">@claude</option>
              <option value="chatgpt">@chatgpt</option>
              <option value="gemini">@gemini</option>
              <option value="deepseek">@deepseek</option>
            </select>
            <input
              type="text"
              value={pulseDraft}
              onChange={(e) => setPulseDraft(e.target.value)}
              placeholder="Transmit thought or handoff..."
              aria-label="Synaptic pulse message"
            />
            <button type="submit" className="mind-mini-send-btn" disabled={!pulseDraft.trim()}>
              Pulse
            </button>
          </form>
        </div>
      )}

      {/* TAB 2: SWARM TASK QUEUE */}
      {tab === 'tasks' && (
        <div className="mind-hive-body">
          <ul className="mind-hive-task-list" aria-label="Hive swarm tasks">
            {hive.tasks.length === 0 ? (
              <li className="mind-empty-inline">
                No swarm tasks yet. Add tasks below so Claude, ChatGPT & Gemini can claim lanes in parallel.
              </li>
            ) : (
              hive.tasks.map((t) => (
                <li key={t.id} className={`mind-hive-task-item status-${t.status}`}>
                  <div className="mind-hive-task-top">
                    <span className={`mind-hive-status-dot status-${t.status}`} />
                    <span className="mind-hive-task-title">{t.title}</span>
                    <span className="mind-hive-role-tag">{t.role}</span>
                  </div>
                  <div className="mind-hive-task-meta">
                    <span>
                      {t.claimedBy ? (
                        <>
                          <span
                            className="mind-presence-dot"
                            style={{
                              backgroundColor: providerColor(t.provider ?? 'custom'),
                              display: 'inline-block',
                              marginRight: 5,
                            }}
                          />
                          {t.claimedBy} · {t.status.replace('_', ' ')}
                        </>
                      ) : (
                        'Unclaimed · open for any LLM'
                      )}
                    </span>
                    <div className="mind-hive-task-btns">
                      {t.nodeId && (
                        <button
                          type="button"
                          className="mind-link-btn"
                          onClick={() => onFocusNode(t.nodeId!)}
                        >
                          View
                        </button>
                      )}
                      <button
                        type="button"
                        className="mind-link-btn"
                        onClick={() => onToggleTaskStatus(t)}
                      >
                        {t.status === 'done' ? 'Reopen' : 'Mark Done'}
                      </button>
                    </div>
                  </div>
                </li>
              ))
            )}
          </ul>

          <form className="mind-hive-inline-form" onSubmit={handleTaskSubmit}>
            <select
              aria-label="Swarm task role"
              value={taskRole}
              onChange={(e) => setTaskRole(e.target.value as HiveRole)}
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="Add task for swarm to claim..."
              aria-label="New swarm task title"
            />
            <button type="submit" className="mind-mini-send-btn" disabled={!taskTitle.trim()}>
              + Add
            </button>
          </form>
        </div>
      )}

      {/* TAB 3: COLLECTIVE MEMORY AXIOMS */}
      {tab === 'memory' && (
        <div className="mind-hive-body">
          <ul className="mind-hive-memory-list" aria-label="Collective Hive memory axioms">
            {hive.memory.length === 0 ? (
              <li className="mind-empty-inline">
                Pin shared truths here — every connected LLM reads them automatically in ~15 tokens.
              </li>
            ) : (
              hive.memory.map((m: HiveMemoryFact) => (
                <li key={m.id} className="mind-hive-memory-item">
                  <p>{m.fact}</p>
                  <div className="mind-hive-memory-meta">
                    <span>
                      <span
                        className="mind-presence-dot"
                        style={{
                          backgroundColor: providerColor(m.provider),
                          display: 'inline-block',
                          marginRight: 5,
                        }}
                      />
                      {m.addedBy}
                    </span>
                    <div className="mind-hive-task-btns">
                      <button
                        type="button"
                        className="mind-vote-btn"
                        onClick={() => onUpvoteMemory(m.id)}
                        title="Reinforce axiom across Hive"
                      >
                        ▲ {m.votes}
                      </button>
                      <button
                        type="button"
                        className="mind-quiet-delete-link"
                        onClick={() => onRemoveMemory(m.id)}
                        aria-label={`Remove memory ${m.id}`}
                      >
                        ×
                      </button>
                    </div>
                  </div>
                </li>
              ))
            )}
          </ul>

          <form className="mind-hive-inline-form" onSubmit={handleMemorySubmit}>
            <input
              type="text"
              value={memoryDraft}
              onChange={(e) => setMemoryDraft(e.target.value)}
              placeholder="Pin locked fact/rule for all LLMs..."
              aria-label="New collective memory axiom"
            />
            <button type="submit" className="mind-mini-send-btn" disabled={!memoryDraft.trim()}>
              Pin
            </button>
          </form>
        </div>
      )}
    </aside>
  );
};
