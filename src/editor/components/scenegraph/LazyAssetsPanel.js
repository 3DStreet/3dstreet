import { lazyPart } from '../lazyPart.jsx';

// Main preloads it, so the tab usually opens at once.
export default lazyPart('Assets panel', () =>
  import('./AssetsPanel').then((m) => m.default)
);
