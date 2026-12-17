import React, { useEffect, useRef, useState } from 'react';
import {
  isReviewableNode,
  type AnchoredComment,
  type CanvasNode,
  type CommentId,
  type NodeId,
  type ReviewLifecycleStatus,
  type ReviewVerdict,
  type ThoughtCardNode,
  type Vec2,
} from '../domain/types';
import { isAllowedLocalEmbedUrl, sanitizeMockupHtml } from '../domain/security';
import { Model3DViewer } from './Model3DViewer';

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export interface NodeReviewDrawerProps {
  readonly node: CanvasNode;
  readonly linkedThoughts: readonly ThoughtCardNode[];
  readonly comments: readonly AnchoredComment[];
  readonly pendingAnchor: Vec2 | null;
  readonly onSetPendingAnchor: (anchor: Vec2) => void;
  readonly onAddComment: (
    nodeId: NodeId,
    body: string,
    verdict: ReviewVerdict,
    anchor: Vec2,
    anchor3d?: { readonly x: number; readonly y: number; readonly z: number },
  ) => void;
  readonly onSubmitReviewDecision: (
    nodeId: NodeId,
    decision: 'approved' | 'changes_requested',
    summary: string,
  ) => void;
  readonly onToggleResolve: (commentId: CommentId) => void;
  readonly onSelectLinkedNode: (nodeId: NodeId) => void;
  readonly onDeleteNode: (nodeId: NodeId) => void;
  readonly onClose: () => void;
}

const STATUS_LABELS: Record<ReviewLifecycleStatus, string> = {
  draft: 'Draft',
  awaiting_review: 'Waiting for your review',
  approved: 'Approved — Agent Resumed',
  changes_requested: 'Changes Sent to Agent',
};

export const NodeReviewDrawer: React.FC<NodeReviewDrawerProps> = ({
  node,
  linkedThoughts,
  comments,
  pendingAnchor,
  onSetPendingAnchor,
  onAddComment,
  onSubmitReviewDecision,
  onToggleResolve,
  onSelectLinkedNode,
  onDeleteNode,
  onClose,
}) => {
  const [draft, setDraft] = useState('');
  const [expanded, setExpanded] = useState(isReviewableNode(node) || node.kind === 'live_embed');
  const [tilt3D, setTilt3D] = useState(false);
  const [tiltAngle, setTiltAngle] = useState<{ rx: number; ry: number }>({ rx: 0, ry: 0 });
  const [pendingAnchor3d, setPendingAnchor3d] = useState<{ x: number; y: number; z: number } | undefined>(undefined);
  const [activeRevision, setActiveRevision] = useState<'current' | 'diff' | number>('current');
  const [embedReloadKey, setEmbedReloadKey] = useState(0);
  const [isListening, setIsListening] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const speechSupported = getSpeechRecognitionCtor() !== null;

  useEffect(() => {
    setActiveRevision('current');
    setPendingAnchor3d(undefined);
  }, [node.id]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, []);

  const anchor = pendingAnchor ?? { x: 0.5, y: 0.5 };
  const reviewable = isReviewableNode(node);
  const showStudioWide = reviewable || node.kind === 'live_embed';
  const reviewStatus: ReviewLifecycleStatus | null = reviewable
    ? (node.reviewStatus ?? 'awaiting_review')
    : null;
  const revisionHistory =
    (node.kind === 'mockup_artifact' || node.kind === 'model_3d') && node.history && node.history.length > 0
      ? node.history
      : [];
  const selectedSnapshot =
    typeof activeRevision === 'number'
      ? revisionHistory.find((h) => h.revision === activeRevision) ?? null
      : null;

  const handlePlacePin = (nextAnchor: Vec2, anchor3d?: { x: number; y: number; z: number }) => {
    onSetPendingAnchor(nextAnchor);
    setPendingAnchor3d(anchor3d);
    inputRef.current?.focus();
  };

  const toggleVoiceDictation = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setIsListening(false);
      return;
    }
    try {
      const rec = new Ctor();
      rec.continuous = false;
      rec.interimResults = false;
      rec.lang = 'en-US';
      rec.onresult = (ev) => {
        const parts: string[] = [];
        for (let i = 0; i < ev.results.length; i++) {
          const item = ev.results[i]?.[0]?.transcript;
          if (item) parts.push(item.trim());
        }
        const spoken = parts.join(' ').trim();
        if (spoken) {
          setDraft((prev) => (prev ? `${prev} ${spoken}` : spoken));
          inputRef.current?.focus();
        }
      };
      rec.onerror = () => setIsListening(false);
      rec.onend = () => setIsListening(false);
      recognitionRef.current = rec;
      rec.start();
      setIsListening(true);
    } catch {
      setIsListening(false);
    }
  };

  const handleSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0.04, Math.min(0.96, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0.04, Math.min(0.96, (e.clientY - rect.top) / Math.max(1, rect.height)));
    handlePlacePin({ x: Number(x.toFixed(2)), y: Number(y.toFixed(2)) });
  };

  const handleSurfaceMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!tilt3D) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
    const ny = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
    setTiltAngle({ rx: -ny * 10, ry: nx * 12 });
  };

  const handleAddNote = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    onAddComment(node.id, trimmed, 'note', anchor, pendingAnchor3d);
    setDraft('');
    setPendingAnchor3d(undefined);
  };

  const handleDecision = (decision: 'approved' | 'changes_requested') => {
    const trimmed = draft.trim();
    if (trimmed) {
      onAddComment(
        node.id,
        trimmed,
        decision === 'approved' ? 'approve' : 'request_changes',
        anchor,
        pendingAnchor3d,
      );
      setDraft('');
      setPendingAnchor3d(undefined);
    }
    onSubmitReviewDecision(node.id, decision, trimmed);
  };

  const notesText =
    selectedSnapshot?.designNotes ??
    (node.kind === 'model_3d' || node.kind === 'mockup_artifact'
      ? node.designNotes
      : node.kind === 'image_artifact'
        ? node.caption
        : node.kind === 'live_embed'
          ? node.notes || `Live local preview mounted from ${node.embedUrl}`
          : node.kind === 'question_card'
            ? node.prompt
            : node.kind === 'sticky_note' || node.kind === 'shape'
              ? node.body
              : node.kind === 'text_item'
                ? node.text
                : node.kind === 'thought_card'
                  ? node.content
                  : `${node.subtitle} linked in this board.`);

  const isExpandedStudio = expanded && showStudioWide;

  return (
    <>
      {isExpandedStudio && (
        <div
          className="mind-studio-backdrop"
          aria-hidden="true"
          onMouseDown={onClose}
        />
      )}
      <aside
        className={`mind-review-drawer ${isExpandedStudio ? 'studio-expanded' : ''}`}
        aria-label={`Review studio for ${node.title}`}
      >
      {/* Calm, Uncluttered Header */}
      <div className="mind-panel-header">
        <div className="mind-drawer-title-group">
          <div className="mind-drawer-badges">
            <span className="mind-card-badge">
              {node.kind === 'model_3d'
                ? `3D MODEL · v${node.revision}`
                : node.kind === 'mockup_artifact'
                  ? `UI MOCKUP · v${node.revision}`
                  : node.kind === 'image_artifact'
                    ? `VISUAL · v${node.revision ?? 1}`
                    : node.kind === 'live_embed'
                      ? 'LIVE LOCALHOST APP'
                      : node.kind === 'question_card'
                        ? 'BRAIN-DIVE PROBE'
                        : node.kind.replace('_', ' ').toUpperCase()}
            </span>
            {reviewStatus && (
              <span className={`mind-review-status-pill status-${reviewStatus}`}>
                <span className="mind-pulse-dot" />
                {STATUS_LABELS[reviewStatus]}
              </span>
            )}
          </div>
          <h2>{node.title}</h2>
        </div>

        <div className="mind-drawer-header-actions">
          {showStudioWide && (
            <button
              type="button"
              className="mind-hud-pill"
              onClick={() => setExpanded((v) => !v)}
              aria-label={expanded ? 'Collapse studio view' : 'Expand studio view'}
            >
              {expanded ? 'Compact' : 'Expand'}
            </button>
          )}
          <button
            type="button"
            className="mind-icon-close"
            onClick={onClose}
            aria-label="Close review panel"
          >
            ×
          </button>
        </div>
      </div>

      <div className={expanded && showStudioWide ? 'mind-studio-grid' : 'mind-studio-stack'}>
        {/* Left: 3D Model Turntable, Revision Diff Stage, Live Localhost App, or Spatial Glass Stage */}
        <div className="mind-studio-stage-col">
          {revisionHistory.length > 0 && (node.kind === 'mockup_artifact' || node.kind === 'model_3d') && (
            <div className="mind-revision-bar" role="tablist" aria-label="Artifact revision history">
              <div className="mind-revision-pills">
                {revisionHistory.map((snap) => (
                  <button
                    key={snap.revision}
                    type="button"
                    role="tab"
                    aria-selected={activeRevision === snap.revision}
                    className={`mind-stage-pill ${activeRevision === snap.revision ? 'active' : ''}`}
                    onClick={() => setActiveRevision(snap.revision)}
                  >
                    v{snap.revision}
                  </button>
                ))}
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeRevision === 'current'}
                  className={`mind-stage-pill ${activeRevision === 'current' ? 'active' : ''}`}
                  onClick={() => setActiveRevision('current')}
                >
                  Current (v{node.revision})
                </button>
              </div>
              {node.kind === 'mockup_artifact' && (
                <button
                  type="button"
                  className={`mind-stage-pill ${activeRevision === 'diff' ? 'active' : ''}`}
                  onClick={() => setActiveRevision(activeRevision === 'diff' ? 'current' : 'diff')}
                >
                  Compare Diff
                </button>
              )}
            </div>
          )}

          {node.kind === 'model_3d' && (
            <div className="mind-drawer-image-box">
              <Model3DViewer
                preset={selectedSnapshot?.preset ?? node.preset}
                objData={selectedSnapshot ? selectedSnapshot.objData : node.objData}
                glbDataBase64={selectedSnapshot ? undefined : node.glbDataBase64}
                accentHex={node.accentHex}
                polyCountLabel={node.polyCountLabel}
                comments={comments}
                pendingAnchor={pendingAnchor}
                onPlacePin={handlePlacePin}
              />
            </div>
          )}

          {node.kind === 'mockup_artifact' && activeRevision === 'diff' && revisionHistory.length > 0 && (
            <div className="mind-drawer-image-box">
              <div className="mind-diff-split" aria-label="Side-by-side revision comparison">
                <div className="mind-diff-pane">
                  <span className="mind-diff-label">
                    Previous · v{revisionHistory[revisionHistory.length - 1]!.revision}
                  </span>
                  <div className="mind-drawer-mockup-stage">
                    <iframe
                      title={`${node.title} previous revision`}
                      sandbox=""
                      srcDoc={sanitizeMockupHtml(
                        revisionHistory[revisionHistory.length - 1]!.mockupHtml ?? node.mockupHtml,
                        false,
                      )}
                      className="mind-mockup-iframe"
                    />
                  </div>
                </div>
                <div className="mind-diff-pane">
                  <span className="mind-diff-label">Current · v{node.revision}</span>
                  <div className="mind-drawer-mockup-stage">
                    <iframe
                      title={`${node.title} current revision`}
                      sandbox=""
                      srcDoc={sanitizeMockupHtml(node.mockupHtml, false)}
                      className="mind-mockup-iframe"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {node.kind === 'mockup_artifact' && activeRevision !== 'diff' && (
            <div className="mind-drawer-image-box">
              <div
                className={`mind-glass-3d-viewport ${tilt3D ? 'is-3d' : ''}`}
                onMouseMove={handleSurfaceMove}
                onMouseLeave={() => setTiltAngle({ rx: 0, ry: 0 })}
              >
                <div
                  className="mind-drawer-mockup-stage mind-glass-3d-plane"
                  style={
                    tilt3D
                      ? {
                          transform: `rotateX(${tiltAngle.rx.toFixed(1)}deg) rotateY(${tiltAngle.ry.toFixed(1)}deg)`,
                        }
                      : undefined
                  }
                >
                  <iframe
                    title={node.title}
                    sandbox=""
                    srcDoc={sanitizeMockupHtml(selectedSnapshot?.mockupHtml ?? node.mockupHtml, false)}
                    className="mind-mockup-iframe"
                  />
                  <div
                    className="mind-pin-overlay"
                    onClick={handleSurfaceClick}
                    role="button"
                    tabIndex={0}
                    aria-label="Click mockup to place spatial review pin"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handlePlacePin({ x: 0.5, y: 0.5 });
                    }}
                  >
                    {comments.map((c, idx) => (
                      <span
                        key={c.id}
                        className={`mind-anchor-pin verdict-${c.verdict} ${c.resolved ? 'resolved' : ''}`}
                        style={{ left: `${c.anchor.x * 100}%`, top: `${c.anchor.y * 100}%` }}
                        title={`${c.authorName}: ${c.body}`}
                      >
                        {idx + 1}
                      </span>
                    ))}
                    {pendingAnchor && (
                      <span
                        className="mind-anchor-pin draft-pin"
                        style={{ left: `${anchor.x * 100}%`, top: `${anchor.y * 100}%` }}
                        title="Target pin coordinates"
                      >
                        +
                      </span>
                    )}
                  </div>
                </div>

                <div className="mind-stage-bar">
                  <span className="mind-stage-tip">Click anywhere on the mockup to pin feedback</span>
                  <button
                    type="button"
                    className={`mind-stage-pill ${tilt3D ? 'active' : ''}`}
                    onClick={() => setTilt3D((v) => !v)}
                  >
                    {tilt3D ? '3D Depth On' : 'Flat View'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {node.kind === 'image_artifact' && (
            <div className="mind-drawer-image-box">
              <div
                className={`mind-glass-3d-viewport ${tilt3D ? 'is-3d' : ''}`}
                onMouseMove={handleSurfaceMove}
                onMouseLeave={() => setTiltAngle({ rx: 0, ry: 0 })}
              >
                <div
                  className="mind-drawer-image-stage mind-glass-3d-plane"
                  style={
                    tilt3D
                      ? {
                          transform: `rotateX(${tiltAngle.rx.toFixed(1)}deg) rotateY(${tiltAngle.ry.toFixed(1)}deg)`,
                        }
                      : undefined
                  }
                  onClick={handleSurfaceClick}
                  role="button"
                  tabIndex={0}
                  aria-label="Click image to place anchored comment pin"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handlePlacePin({ x: 0.5, y: 0.5 });
                  }}
                >
                  <img src={node.imageUrl} alt={node.title} />
                  {comments.map((c, idx) => (
                    <span
                      key={c.id}
                      className={`mind-anchor-pin verdict-${c.verdict} ${c.resolved ? 'resolved' : ''}`}
                      style={{ left: `${c.anchor.x * 100}%`, top: `${c.anchor.y * 100}%` }}
                    >
                      {idx + 1}
                    </span>
                  ))}
                  {pendingAnchor && (
                    <span
                      className="mind-anchor-pin draft-pin"
                      style={{ left: `${anchor.x * 100}%`, top: `${anchor.y * 100}%` }}
                    >
                      +
                    </span>
                  )}
                </div>
                <div className="mind-stage-bar">
                  <span className="mind-stage-tip">Click image to drop a numbered pin</span>
                  <button
                    type="button"
                    className={`mind-stage-pill ${tilt3D ? 'active' : ''}`}
                    onClick={() => setTilt3D((v) => !v)}
                  >
                    {tilt3D ? '3D Depth On' : 'Flat View'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {node.kind === 'live_embed' && (
            <div className="mind-drawer-image-box">
              <div className="mind-live-url-bar">
                <span>● {node.embedUrl}</span>
                <button
                  type="button"
                  className="mind-stage-pill"
                  onClick={() => setEmbedReloadKey((k) => k + 1)}
                >
                  Reload
                </button>
              </div>
              <div className="mind-drawer-mockup-stage">
                {isAllowedLocalEmbedUrl(node.embedUrl) ? (
                  <iframe
                    key={embedReloadKey}
                    title={node.title}
                    src={node.embedUrl}
                    sandbox="allow-scripts allow-same-origin allow-forms"
                    className="mind-mockup-iframe"
                  />
                ) : (
                  <div className="mind-empty-inline">Blocked non-localhost URL for security.</div>
                )}
              </div>
            </div>
          )}

          {/* Clean single Agent Note card + compact linked pills */}
          <div className="mind-agent-notes-card">
            <div className="mind-notes-header">
              <span className="mind-card-badge">AGENT NOTES</span>
              <span className="mind-notes-author">by {String(node.createdBy)}</span>
            </div>
            <p>{notesText}</p>
            {linkedThoughts.length > 0 && (
              <div className="mind-linked-pills">
                {linkedThoughts.map((th) => (
                  <button
                    key={th.id}
                    type="button"
                    className="mind-linked-pill-btn"
                    onClick={() => onSelectLinkedNode(th.id)}
                  >
                    ↗ {th.title}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Ultra-Simple Single-Input Review Column */}
        <div className="mind-studio-review-col">
          <div className="mind-comments-section simple-flow">
            <h3>Review Notes ({comments.length})</h3>

            <div className="mind-comments-scroll">
              {comments.length === 0 ? (
                <div className="mind-empty-inline">
                  {node.kind === 'model_3d'
                    ? 'Drag to spin the 3D model, or switch to Drop Pin to comment on a specific area.'
                    : 'Click anywhere on the preview to pin feedback, or approve below.'}
                </div>
              ) : (
                <ul className="mind-comment-list">
                  {comments.map((c, idx) => (
                    <li key={c.id} className={`mind-comment-item ${c.resolved ? 'resolved' : ''}`}>
                      <div className="mind-comment-head">
                        <span className="mind-comment-pin-label">
                          <span className={`mind-inline-pin-num verdict-${c.verdict}`}>{idx + 1}</span>
                          {c.authorName}
                        </span>
                        <button
                          type="button"
                          className="mind-link-btn"
                          onClick={() => onToggleResolve(c.id)}
                        >
                          {c.resolved ? 'Reopen' : 'Done'}
                        </button>
                      </div>
                      <p className="mind-comment-body">{c.body}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Single clean input — zero duplicate boxes */}
            <form className="mind-simple-composer" onSubmit={handleAddNote}>
              <textarea
                ref={inputRef}
                rows={3}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleAddNote();
                  }
                }}
                placeholder={
                  pendingAnchor
                    ? `Write feedback for pin at (${Math.round(anchor.x * 100)}%, ${Math.round(anchor.y * 100)}%)...`
                    : 'Write feedback or click preview to pin a spot...'
                }
                aria-label="Review comment text"
              />
              <div className="mind-composer-row">
                <span className="mind-pin-coord-hint">
                  {pendingAnchor
                    ? `${pendingAnchor3d ? '3D Pin' : 'Pin'} @ ${Math.round(anchor.x * 100)}%, ${Math.round(anchor.y * 100)}%`
                    : 'Enter to pin · @agent to route'}
                </span>
                <div className="mind-composer-actions">
                  <button
                    type="button"
                    className={`mind-mic-btn ${isListening ? 'listening' : ''}`}
                    disabled={!speechSupported}
                    onClick={toggleVoiceDictation}
                    title={
                      speechSupported
                        ? isListening
                          ? 'Stop voice dictation'
                          : 'Dictate voice note'
                        : 'Web Speech API not supported in this browser'
                    }
                    aria-label={isListening ? 'Stop voice dictation' : 'Dictate voice note'}
                  >
                    {isListening ? '● Rec' : 'Mic'}
                  </button>
                  <button type="submit" className="mind-hud-pill" disabled={!draft.trim()}>
                    Pin Comment
                  </button>
                </div>
              </div>
            </form>

            {/* Crystal-clear two-button decision footer */}
            {reviewable && (
              <div className="mind-simple-verdict-bar">
                <button
                  type="button"
                  className="mind-btn-revisions"
                  onClick={() => handleDecision('changes_requested')}
                >
                  Request Changes
                </button>
                <button
                  type="button"
                  className="mind-btn-approve"
                  onClick={() => handleDecision('approved')}
                >
                  Approve & Resume Agent
                </button>
              </div>
            )}

            <div className="mind-quiet-footer-row">
              <button
                type="button"
                className="mind-quiet-delete-link"
                onClick={() => onDeleteNode(node.id)}
              >
                Remove from board
              </button>
            </div>
          </div>
        </div>
      </div>
    </aside>
    </>
  );
};
