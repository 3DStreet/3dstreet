import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import PlanImageView from '@/editor/components/elements/PlanAlignPanel/PlanImageView.jsx';

vi.mock('@/editor/lib/planAlignViewport.js', () => ({
  POINT_COLORS: ['#f00', '#00f']
}));

// Panning and clicking the plan while aligning it.

// jsdom has no PointerEvent: a MouseEvent with a pointerId stands in.
const pointer = (type, x, y, { buttons = 0, pointerId = 1 } = {}) => {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    buttons
  });
  Object.defineProperty(event, 'pointerId', { value: pointerId });
  fireEvent(screen.getByTestId('plan-align-image'), event);
};
const held = { buttons: 1 };
const transform = () => document.querySelector('img').style.transform;

describe('PlanImageView', () => {
  let onPick;

  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(100);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(100);
    HTMLElement.prototype.setPointerCapture = vi.fn();
    onPick = vi.fn();
    render(
      <PlanImageView
        url="plan.png"
        size={{ width: 100, height: 100 }}
        points={[]}
        picking
        onPick={onPick}
      />
    );
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    delete HTMLElement.prototype.setPointerCapture;
  });

  it('pans while the button is held, and a pan is not a click', () => {
    pointer('pointerdown', 50, 50, held);
    pointer('pointermove', 70, 60, held);
    pointer('pointerup', 70, 60);
    expect(transform()).toBe('translate(20px, 10px)');
    expect(onPick).not.toHaveBeenCalled();
  });

  it('places a point on a click', () => {
    pointer('pointerdown', 50, 40, held);
    pointer('pointerup', 50, 40);
    expect(onPick).toHaveBeenCalledWith({ x: 50, y: 40 });
  });

  it('stops panning when the release was never seen', () => {
    pointer('pointerdown', 50, 50, held);
    pointer('pointermove', 70, 60, held);
    pointer('pointermove', 5, 5);
    pointer('pointermove', 90, 90, held);
    expect(transform()).toBe('translate(20px, 10px)');
  });

  it('stops panning when it loses the pointer', () => {
    pointer('pointerdown', 50, 50, held);
    pointer('pointermove', 70, 60, held);
    pointer('lostpointercapture', 70, 60);
    pointer('pointermove', 90, 90, held);
    expect(transform()).toBe('translate(20px, 10px)');
  });

  it('does not let the browser start a drag of its own', () => {
    const event = new Event('dragstart', { bubbles: true, cancelable: true });
    fireEvent(document.querySelector('img'), event);
    expect(event.defaultPrevented).toBe(true);
  });
});
