import PropTypes from 'prop-types';
import { useEffect, useRef, useState } from 'react';
import classNames from 'classnames';
import { FormattedMessage, defineMessages, useIntl } from 'react-intl';
import Modal from '@shared/components/Modal/Modal.jsx';
import usePdfPageStore from '../../../state/pdfPageStore.js';
import { planMessages } from '../../../lib/planMessages.js';
import { Sheen } from '../LoadOnOpen/Sheen.jsx';
import styles from './PdfPageModal.module.scss';

const THUMBNAIL_PX = 360;

/** One page's button. Its picture is drawn when it scrolls into view. */
const PageButton = ({ pdf, number, pickedNumber, onPick }) => {
  const holderRef = useRef(null);
  const [isWaiting, setIsWaiting] = useState(true);
  const isPicked = pickedNumber === number;

  useEffect(() => {
    const holder = holderRef.current;
    let isGone = false;
    const observer = new IntersectionObserver(
      async ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        try {
          const canvas = await pdf.renderThumbnail(number, THUMBNAIL_PX);
          if (isGone || !canvas) return;
          holder.replaceChildren(canvas);
          setIsWaiting(false);
        } catch (error) {
          // Closing the dialog closes the file under a page being drawn.
          if (isGone) return;
          console.warn('Drawing a PDF page failed:', error);
          setIsWaiting(false);
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(holder);
    return () => {
      isGone = true;
      observer.disconnect();
    };
  }, [pdf, number]);

  return (
    <button
      type="button"
      className={classNames(styles.page, isPicked && styles.picked)}
      disabled={!!pickedNumber}
      aria-busy={isPicked}
      onClick={() => onPick(number)}
    >
      <span className={styles.thumbnail}>
        <span ref={holderRef} className={styles.picture} />
        {(isPicked || (isWaiting && !pickedNumber)) && (
          <Sheen className={styles.sheen} />
        )}
      </span>
      <span>
        <FormattedMessage
          id="pdfPageModal.page"
          defaultMessage="Page {number}"
          values={{ number }}
        />
      </span>
    </button>
  );
};

PageButton.propTypes = {
  pdf: PropTypes.object.isRequired,
  number: PropTypes.number.isRequired,
  pickedNumber: PropTypes.number,
  onPick: PropTypes.func.isRequired
};

const messages = defineMessages({
  choose: { id: 'pdfPageModal.title', defaultMessage: 'Choose a page' }
});
const TITLES = {
  reading: planMessages.readingPdf,
  choosing: messages.choose,
  drawing: planMessages.preparingPage
};

/**
 * Follows a PDF import (planFile.js): reading the file, asking which page to
 * place, and drawing it. Not loaded on demand: it answers the click that chose
 * the file.
 */
export const PdfPageModal = () => {
  const intl = useIntl();
  const request = usePdfPageStore((state) => state.request);
  const pick = usePdfPageStore((state) => state.pick);
  const cancel = usePdfPageStore((state) => state.cancel);
  if (!request) return null;
  const { pdf, fileName, stage, pageNumber } = request;

  return (
    <Modal
      isOpen
      className={styles.modal}
      onClose={cancel}
      // A stray click must not throw away work under way.
      closeOnClickOutside={stage === 'choosing'}
      title={intl.formatMessage(TITLES[stage])}
    >
      <div className={styles.body} aria-busy={stage !== 'choosing'}>
        <p className={styles.fileName}>{fileName}</p>
        {pdf?.pageCount > 1 ? (
          <div className={styles.pages}>
            {Array.from({ length: pdf.pageCount }, (_, index) => (
              <PageButton
                key={index}
                pdf={pdf}
                number={index + 1}
                pickedNumber={pageNumber}
                onPick={pick}
              />
            ))}
          </div>
        ) : (
          <Sheen className={styles.placeholder} />
        )}
      </div>
    </Modal>
  );
};
