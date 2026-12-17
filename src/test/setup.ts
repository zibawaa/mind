import '@testing-library/jest-dom/vitest';

// Minimal deterministic 2D canvas context stub for jsdom unit tests
if (typeof HTMLCanvasElement !== 'undefined') {
  HTMLCanvasElement.prototype.getContext = (() => {
    const noop = () => {};
    return {
      setTransform: noop,
      fillRect: noop,
      clearRect: noop,
      beginPath: noop,
      arc: noop,
      moveTo: noop,
      lineTo: noop,
      closePath: noop,
      stroke: noop,
      fill: noop,
      save: noop,
      restore: noop,
      fillText: noop,
      drawImage: noop,
      createRadialGradient: () => ({ addColorStop: noop }),
    };
  }) as unknown as typeof HTMLCanvasElement.prototype.getContext;
}
