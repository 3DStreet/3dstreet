import { Suspense, createElement, lazy } from 'react';
import usePlanAlignStore from '../../../state/planAlignStore.js';

// Loaded on first use (bundle budget).
const LazyPanel = lazy(() =>
  import('./PlanAlignPanel.component.jsx').then((m) => ({
    default: m.PlanAlignPanel
  }))
);

export const PlanAlignPanel = () => {
  const isOpen = usePlanAlignStore((state) => !!state.entityId);
  return isOpen
    ? createElement(Suspense, { fallback: null }, createElement(LazyPanel))
    : null;
};
