/**
 * ShareModal loads when it first opens (its own chunk), keeping the Share UI
 * and team-sharing controls out of the editor's main bundle
 * (rspack.prod.config.js).
 */
import { createElement } from 'react';
import { LoadOnOpen, ShareSkeleton } from '../LoadOnOpen';

const loadShareModal = () =>
  import('./ShareModal.component.jsx').then((m) => m.ShareModal);

export const ShareModal = () =>
  createElement(LoadOnOpen, {
    modal: 'share',
    load: loadShareModal,
    skeleton: ShareSkeleton,
    // It must not show the last scene's title and access while it reads this
    // one's.
    keepMounted: false
  });
