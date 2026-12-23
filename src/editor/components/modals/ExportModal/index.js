import { Suspense, createElement, lazy, useState } from 'react';
import useStore from '@/store';

// Loads the first time it opens (bundle budget), then stays, so its settings
// are still there the next time.
const LazyExportModal = lazy(() =>
  import('./ExportModal.component.jsx').then((m) => ({
    default: m.ExportModal
  }))
);

export const ExportModal = () => {
  const isOpen = useStore((state) => state.modal === 'export');
  const [hasOpened, setHasOpened] = useState(false);
  if (isOpen && !hasOpened) setHasOpened(true);
  return hasOpened
    ? createElement(
        Suspense,
        { fallback: null },
        createElement(LazyExportModal)
      )
    : null;
};
