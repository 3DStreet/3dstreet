/**
 * Bollard Buddy - React island entry point
 * Handles auth UI mounting for the AR street furniture placement app
 */

// First: takes a sign-in link out of the URL
import '@shared/auth/emailLinkLanding';
// Import Tailwind CSS (bundled via webpack)
import '@shared/utils/translateGuard';
import '../styles/tailwind.css';
// Import modal styles for auth components
import './styles.css';

import { auth } from '@shared/services/firebase.js';
import { mountAuthUI } from './mount-auth.jsx';
import { mountAssets } from './mount-assets.js';
import { mountAppSwitcher } from './mount-app-switcher.jsx';
import { localizePage } from './localize-page.js';

// Expose auth for compatibility with vanilla JS
window.firebaseAuth = auth;

// Localize the static AR page markup right away. This bundle is the last
// element in <body>, so the DOM is fully parsed and we can translate before
// paint instead of waiting for DOMContentLoaded (avoids a flash of English).
localizePage();

// Initialize on DOMContentLoaded
document.addEventListener('DOMContentLoaded', async () => {
  console.log('Bollard Buddy React island initializing...');

  // Mount React app switcher
  mountAppSwitcher();

  // Mount React auth UI
  mountAuthUI();

  // Mount React Assets sidebar
  await mountAssets();

  console.log('Bollard Buddy React island initialized');
});
