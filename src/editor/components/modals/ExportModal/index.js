import { createElement } from 'react';
import { ExportSkeleton, LoadOnOpen } from '../LoadOnOpen';

// Loads the first time it opens (bundle budget), then stays, so its settings
// are still there the next time.
const load = () =>
  import('./ExportModal.component.jsx').then((m) => m.ExportModal);

export const ExportModal = () =>
  createElement(LoadOnOpen, {
    modal: 'export',
    load,
    skeleton: ExportSkeleton
  });
