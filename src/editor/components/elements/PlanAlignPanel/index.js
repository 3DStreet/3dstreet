import { Suspense, createElement } from 'react';
import usePlanAlignStore from '../../../state/planAlignStore.js';
import { lazyOrReload } from '../../modals/LoadOnOpen';

// Loaded on first use (bundle budget).
const LazyPanel = lazyOrReload(
  () =>
    import('./PlanAlignPanel.component.jsx').then((m) => ({
      default: m.PlanAlignPanel
    })),
  () => usePlanAlignStore.getState().stop()
);

export const PlanAlignPanel = () => {
  const isOpen = usePlanAlignStore((state) => !!state.entityId);
  return isOpen
    ? createElement(Suspense, { fallback: null }, createElement(LazyPanel))
    : null;
};
