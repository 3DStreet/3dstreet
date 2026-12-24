/**
 * Lazy-load ShareModal on first open (its own chunk), keeping the Share UI and
 * team-sharing controls out of the editor's main bundle (rspack.prod.config.js).
 */
import { createElement, Suspense } from 'react';
import useStore from '@/store';
import { lazyOrReload } from '../LoadOnOpen';

const LazyShareModal = lazyOrReload(
  () =>
    import('./ShareModal.component.jsx').then((module) => ({
      default: module.ShareModal
    })),
  () => useStore.getState().setModal(null)
);

export function ShareModal() {
  const isOpen = useStore((state) => state.modal === 'share');
  if (!isOpen) return null;
  return createElement(
    Suspense,
    { fallback: null },
    createElement(LazyShareModal)
  );
}
