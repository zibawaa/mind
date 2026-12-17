import React from 'react';
import {
  COLOR_PALETTES,
  DEFAULT_VISUAL_SETTINGS,
  type ColorSwatchId,
  type QualityPreset,
  type VisualSettings,
} from '../domain/types';

export interface CustomizePanelProps {
  readonly settings: VisualSettings;
  readonly onChange: (next: VisualSettings) => void;
  readonly onClose: () => void;
}

const SWATCH_ORDER: readonly ColorSwatchId[] = [
  'emerald',
  'cyan',
  'periwinkle',
  'lavender',
  'amber',
  'white',
];

const QUALITY_OPTIONS: readonly { readonly id: QualityPreset; readonly label: string }[] = [
  { id: 'fast', label: 'Fast' },
  { id: 'high', label: 'High' },
  { id: 'max', label: 'Max' },
];

export const CustomizePanel: React.FC<CustomizePanelProps> = ({ settings, onChange, onClose }) => {
  const update = <K extends keyof VisualSettings>(key: K, value: VisualSettings[K]) => {
    onChange({ ...settings, [key]: value });
  };

  return (
    <aside className="mind-customize-panel" aria-label="Customize orbital visual settings">
      <div className="mind-panel-header">
        <h2>Customize</h2>
        <button
          type="button"
          className="mind-icon-close"
          onClick={onClose}
          aria-label="Close customize panel"
        >
          ×
        </button>
      </div>

      <div className="mind-customize-row">
        <span className="mind-customize-label">Color</span>
        <div className="mind-swatch-group" role="radiogroup" aria-label="Constellation color">
          {SWATCH_ORDER.map((swatchId) => {
            const palette = COLOR_PALETTES[swatchId];
            const active = settings.color === swatchId;
            return (
              <button
                key={swatchId}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={palette.label}
                className={`mind-swatch ${active ? 'active' : ''}`}
                style={{ backgroundColor: palette.hex }}
                onClick={() => update('color', swatchId)}
              />
            );
          })}
        </div>
      </div>

      <SliderRow
        label="Glow"
        value={settings.glow}
        min={0}
        max={4}
        step={0.05}
        format={(v) => v.toFixed(2)}
        onChange={(v) => update('glow', v)}
      />
      <SliderRow
        label="Glow size"
        value={settings.glowSize}
        min={0.2}
        max={2}
        step={0.05}
        format={(v) => v.toFixed(2)}
        onChange={(v) => update('glowSize', v)}
      />
      <SliderRow
        label="Node size"
        value={settings.nodeSize}
        min={0.5}
        max={6}
        step={0.05}
        format={(v) => v.toFixed(2)}
        onChange={(v) => update('nodeSize', v)}
      />
      <SliderRow
        label="Links"
        value={settings.links}
        min={0}
        max={1.5}
        step={0.05}
        format={(v) => v.toFixed(2)}
        onChange={(v) => update('links', v)}
      />
      <SliderRow
        label="Rings"
        value={settings.rings}
        min={0}
        max={1}
        step={0.05}
        format={(v) => v.toFixed(2)}
        onChange={(v) => update('rings', v)}
      />
      <SliderRow
        label="Light beads"
        value={settings.lightBeads}
        min={0}
        max={1200}
        step={20}
        format={(v) => String(Math.round(v))}
        onChange={(v) => update('lightBeads', v)}
      />
      <SliderRow
        label="Bead speed"
        value={settings.beadSpeed}
        min={0}
        max={8}
        step={0.1}
        format={(v) => v.toFixed(2)}
        onChange={(v) => update('beadSpeed', v)}
      />
      <SliderRow
        label="Spin"
        value={settings.spin}
        min={0}
        max={5}
        step={0.1}
        format={(v) => v.toFixed(2)}
        onChange={(v) => update('spin', v)}
      />

      <ToggleRow label="Comets" checked={settings.comets} onToggle={() => update('comets', !settings.comets)} />
      <ToggleRow label="Pulse" checked={settings.pulse} onToggle={() => update('pulse', !settings.pulse)} />
      <ToggleRow label="Stars" checked={settings.stars} onToggle={() => update('stars', !settings.stars)} />
      <ToggleRow
        label="Folder names"
        checked={settings.folderNames}
        onToggle={() => update('folderNames', !settings.folderNames)}
      />
      <ToggleRow
        label="Save GPU in background"
        checked={settings.saveGpuInBackground}
        onToggle={() => update('saveGpuInBackground', !settings.saveGpuInBackground)}
      />

      <div className="mind-customize-row">
        <span className="mind-customize-label">Quality</span>
        <div className="mind-quality-group" role="radiogroup" aria-label="Render quality">
          {QUALITY_OPTIONS.map((q) => (
            <button
              key={q.id}
              type="button"
              role="radio"
              aria-checked={settings.quality === q.id}
              className={`mind-quality-btn ${settings.quality === q.id ? 'active' : ''}`}
              onClick={() => update('quality', q.id)}
            >
              {q.label}
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        className="mind-reset-default-btn"
        onClick={() => onChange(DEFAULT_VISUAL_SETTINGS)}
      >
        Reset to default
      </button>
    </aside>
  );
};

const SliderRow: React.FC<{
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly format: (v: number) => string;
  readonly onChange: (v: number) => void;
}> = ({ label, value, min, max, step, format, onChange }) => {
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  return (
    <label className="mind-customize-row">
      <span className="mind-customize-label">{label}</span>
      <div className="mind-slider-wrap">
        <input
          type="range"
          className="mind-range-slider"
          min={min}
          max={max}
          step={step}
          value={value}
          style={{ '--fill-pct': `${pct}%` } as React.CSSProperties}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        <span className="mind-slider-val">{format(value)}</span>
      </div>
    </label>
  );
};

const ToggleRow: React.FC<{
  readonly label: string;
  readonly checked: boolean;
  readonly onToggle: () => void;
}> = ({ label, checked, onToggle }) => (
  <div className="mind-customize-row">
    <span className="mind-customize-label">{label}</span>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={`mind-pill-toggle ${checked ? 'on' : 'off'}`}
      onClick={onToggle}
    >
      <span className="mind-pill-toggle-text">{checked ? 'On' : 'Off'}</span>
    </button>
  </div>
);
