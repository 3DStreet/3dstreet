import PropTypes from 'prop-types';
import { useEffect, useRef } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import Modal from '@shared/components/Modal/Modal.jsx';
import usePdfPageStore from '../../../state/pdfPageStore.js';
import styles from './PdfPageModal.module.scss';

const THUMBNAIL_PX = 360;

/** One page's button. Its picture is drawn when it scrolls into view. */
const PageButton = ({ pdf, number, onPick }) => {
  const holderRef = useRef(null);

  useEffect(() => {
    const holder = holderRef.current;
    let isGone = false;
    const observer = new IntersectionObserver(
      async ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        try {
          const canvas = await pdf.renderToCanvas(number, THUMBNAIL_PX);
          if (!isGone) holder.replaceChildren(canvas);
        } catch (error) {
          // Closing the dialog closes the file under a page being drawn.
          if (!isGone) console.warn('Drawing a PDF page failed:', error);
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
      className={styles.page}
      onClick={() => onPick(number)}
    >
      <span ref={holderRef} className={styles.thumbnail} />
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
  onPick: PropTypes.func.isRequired
};

/** Asks which page of a PDF to place (planFile.js). */
export const PdfPageModal = () => {
  const intl = useIntl();
  const request = usePdfPageStore((state) => state.request);
  const answer = usePdfPageStore((state) => state.answer);
  if (!request) return null;
  const { pdf, fileName } = request;

  return (
    <Modal
      isOpen
      className={styles.modal}
      onClose={() => answer(null)}
      title={intl.formatMessage({
        id: 'pdfPageModal.title',
        defaultMessage: 'Choose a page'
      })}
    >
      <div className={styles.body}>
        <p className={styles.fileName}>{fileName}</p>
        <div className={styles.pages}>
          {Array.from({ length: pdf.pageCount }, (_, index) => (
            <PageButton
              key={index}
              pdf={pdf}
              number={index + 1}
              onPick={answer}
            />
          ))}
        </div>
      </div>
    </Modal>
  );
};
