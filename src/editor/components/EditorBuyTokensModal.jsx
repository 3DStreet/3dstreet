/**
 * Editor-side adapter around the shared BuyTokensModal (#1374).
 *
 * Opened via useStore.startBuyTokens() when a paid (Pro/Max) user hits a
 * gen-token shortfall — e.g. capture & render with an exhausted balance —
 * or routed from EditorUpgradeModal.onAlreadyPro when a token paywall finds
 * the user already paid. Purchase verification (token-bump poll +
 * tokenCountChanged broadcast, which AuthProvider listens to) lives in the
 * shared modal; this adapter only wires the editor's modal store.
 */
import { useEffect } from 'react';
import { useAuthContext } from '../contexts/index.js';
import useStore from '@/store';
import { LoadOnOpen } from './modals/LoadOnOpen';

// Loads the first time it opens (bundle budget), with the checkout and Stripe.
const loadBuyTokensModal = () =>
  import('@shared/components/BuyTokensModal').then((m) => m.default);

const EditorBuyTokensModal = () => {
  const { currentUser } = useAuthContext();
  const modal = useStore((state) => state.modal);
  const setModal = useStore((state) => state.setModal);
  const buyTokensSource = useStore((state) => state.buyTokensSource);
  const startBuyTokens = useStore((state) => state.startBuyTokens);
  const startCheckout = useStore((state) => state.startCheckout);
  const returnToPreviousModal = useStore(
    (state) => state.returnToPreviousModal
  );

  // The shared TokenDetailsCard's "Get More Tokens" button dispatches
  // openPurchaseModal. Today only the generator renders that card (the
  // editor's TokenDisplayInner usages don't pass showDetails), so this
  // listener is defensive: it makes the shared card safe to enable in the
  // editor later instead of being a silent no-op. Route by token type and
  // plan: gen-token shortfalls for paid users go to the pack modal,
  // everything else to the appropriate upgrade paywall surface.
  useEffect(() => {
    const handleOpenPurchase = (e) => {
      const tokenType = e?.detail?.tokenType;
      if (tokenType === 'geoToken') {
        startCheckout('geo');
      } else if (currentUser?.isPro) {
        startBuyTokens('token_details_card');
      } else {
        startCheckout('image');
      }
    };
    window.addEventListener('openPurchaseModal', handleOpenPurchase);
    return () =>
      window.removeEventListener('openPurchaseModal', handleOpenPurchase);
  }, [currentUser?.isPro, startBuyTokens, startCheckout]);

  return (
    <LoadOnOpen
      modal="buy-tokens"
      load={loadBuyTokensModal}
      componentProps={{
        isOpen: modal === 'buy-tokens',
        // Close and success both land back at the trigger modal (e.g. the
        // screenshot modal) — same routing as EditorUpgradeModal.
        onClose: returnToPreviousModal,
        onSuccess: returnToPreviousModal,
        source: buyTokensSource || 'editor',
        onSignIn: () => setModal('signin', true),
        // Free user landed here (e.g. plan lapsed mid-flow) — send them to the
        // upgrade paywall. Plain setModal keeps previousModal intact so closing
        // the paywall still returns to the modal that triggered the shortfall.
        onUpgradeInstead: () => setModal('payment')
      }}
    />
  );
};

export default EditorBuyTokensModal;
