import { Suspense, createElement, lazy } from 'react';
import usePdfPageStore from '../../../state/pdfPageStore.js';

// Loaded on first use (bundle budget).
const LazyModal = lazy(() =>
  import('./PdfPageModal.component.jsx').then((m) => ({
    default: m.PdfPageModal
  }))
);

export const PdfPageModal = () => {
  const isOpen = usePdfPageStore((state) => !!state.request);
  return isOpen
    ? createElement(Suspense, { fallback: null }, createElement(LazyModal))
    : null;
};
