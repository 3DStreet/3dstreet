import { Suspense, createElement } from 'react';
import usePdfPageStore from '../../../state/pdfPageStore.js';
import { lazyOrReload } from '../LoadOnOpen';

// Loaded on first use (bundle budget).
const LazyModal = lazyOrReload(
  () =>
    import('./PdfPageModal.component.jsx').then((m) => ({
      default: m.PdfPageModal
    })),
  () => usePdfPageStore.getState().answer(null)
);

export const PdfPageModal = () => {
  const isOpen = usePdfPageStore((state) => !!state.request);
  return isOpen
    ? createElement(Suspense, { fallback: null }, createElement(LazyModal))
    : null;
};
