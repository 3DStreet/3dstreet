import { useEffect, useReducer } from 'react';
import { useIntl } from 'react-intl';
import { loadFailedMessage } from './modals/LoadOnOpen/loadFailedMessage.js';

const RETRY_DELAYS_MS = [1000, 4000];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * A part of the editor's own window (a side panel, not a modal: those use
 * LoadOnOpen) whose code downloads after the first render instead of holding
 * it up. Mounting it starts the download; it renders nothing until then, and
 * at once on every later mount.
 *
 * Not React.lazy: that remembers a failed download forever and throws it at
 * the ErrorBoundary, which replaces the whole editor. This tries again, then
 * says so and leaves the space empty.
 *
 * @param {string} name for the error report
 * @param {() => Promise<React.ComponentType>} load
 * @returns a component, with preload() to have the code ready before it mounts
 */
export function lazyPart(name, load) {
  let Loaded = null;
  let pending = null;

  const loadWithRetry = async () => {
    for (const delay of RETRY_DELAYS_MS) {
      try {
        return await load();
      } catch {
        await wait(delay);
      }
    }
    return load();
  };

  const preload = () => {
    pending ??= loadWithRetry().then(
      (Component) => {
        Loaded = Component;
      },
      (error) => {
        pending = null;
        throw error;
      }
    );
    return pending;
  };

  function LazyPart(props) {
    const intl = useIntl();
    const [, rerender] = useReducer((count) => count + 1, 0);
    useEffect(() => {
      if (Loaded) return;
      let cancelled = false;
      preload().then(
        () => {
          if (!cancelled) rerender();
        },
        (error) => {
          console.error(`Loading the ${name} failed:`, error);
          if (cancelled) return;
          STREET.notify?.errorMessage(intl.formatMessage(loadFailedMessage));
        }
      );
      return () => {
        cancelled = true;
      };
    }, [intl]);
    return Loaded ? <Loaded {...props} /> : null;
  }
  LazyPart.preload = preload;
  return LazyPart;
}
