import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { useIntl } from 'react-intl';
import useStore from '@/store';
import { loadFailedMessage } from './loadFailedMessage.js';
import { DialogSkeleton } from './skeletons.jsx';
import styles from './LoadOnOpen.module.scss';

/**
 * A modal whose code loads the first time it opens (bundle budget), then stays
 * mounted, unless `keepMounted` is false: then each opening starts afresh. Until the code arrives, `skeleton` stands in for it, so the click
 * is answered at once.
 *
 * Not React.lazy: Suspense holds a fallback on screen for up to half a second
 * even when the chunk arrives sooner, and remembers a failed download forever.
 * Here a failed download closes the modal, and the next open tries again.
 *
 * @param {string} modal the store's modal name
 * @param {() => Promise<React.ComponentType>} load a stable function
 * @param {React.ComponentType<{onClose: () => void}>} [skeleton] one shaped like
 *   the modal; else a plain window, shown only when the code takes a moment
 * @param {object} [componentProps] passed to the loaded component
 */
export function LoadOnOpen({
  modal,
  load,
  skeleton: Skeleton = DialogSkeleton,
  componentProps,
  keepMounted = true
}) {
  const intl = useIntl();
  const isOpen = useStore((state) => state.modal === modal);
  const [Component, setComponent] = useState(null);
  // The real modal replaces an open skeleton: it must not fade in again.
  const [replacesSkeleton, setReplacesSkeleton] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setReplacesSkeleton(false);
      return;
    }
    if (Component) return;
    let cancelled = false;
    load().then(
      (Loaded) => {
        if (cancelled) return;
        setReplacesSkeleton(true);
        setComponent(() => Loaded);
      },
      (error) => {
        console.error(`Loading the ${modal} modal failed:`, error);
        if (cancelled) return;
        useStore.getState().setModal(null);
        STREET.notify.errorMessage(intl.formatMessage(loadFailedMessage));
      }
    );
    return () => {
      cancelled = true;
    };
  }, [isOpen, Component, load, modal, intl]);

  if (!isOpen && !(Component && keepMounted)) return null;
  if (Component) {
    return (
      <div className={replacesSkeleton ? styles.noFadeIn : styles.host}>
        <Component {...componentProps} />
      </div>
    );
  }
  return <Skeleton onClose={() => useStore.getState().setModal(null)} />;
}

LoadOnOpen.propTypes = {
  modal: PropTypes.string.isRequired,
  load: PropTypes.func.isRequired,
  skeleton: PropTypes.elementType,
  componentProps: PropTypes.object,
  keepMounted: PropTypes.bool
};
