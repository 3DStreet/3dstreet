import { lazy, useEffect } from 'react';
import { useIntl } from 'react-intl';
import { loadFailedMessage } from './loadFailedMessage.js';

/**
 * React.lazy for code that loads when a window opens. A failed load closes the
 * window with a message instead of throwing, which would replace the whole
 * editor with the ErrorBoundary. It fails in a tab left open across a deploy:
 * chunk names don't change between builds, so the old page gets a new file.
 * Only a reload helps then, and React.lazy never loads again anyway.
 *
 * @param {() => Promise<{default: React.ComponentType}>} load
 * @param {() => void} close closes what was opening
 */
export function lazyOrReload(load, close) {
  const LoadFailed = () => {
    const intl = useIntl();
    useEffect(() => {
      close();
      STREET.notify.errorMessage(intl.formatMessage(loadFailedMessage));
    }, [intl]);
    return null;
  };
  return lazy(() =>
    load().catch((error) => {
      console.error('Loading a window failed:', error);
      return { default: LoadFailed };
    })
  );
}
