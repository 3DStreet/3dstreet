// User-facing sentences raised outside React by the plan import and plan
// layer code, resolved as in shapeDrawMessages.js.
import { defineMessages } from 'react-intl';
import { MESSAGES } from '../i18n/messages.js';
import { getActiveLocale } from '@shared/utils/format';

export const planMessages = defineMessages({
  alignTitle: { id: 'planAlign.title', defaultMessage: 'Align to map' },
  readingPdf: {
    id: 'planLayer.readingPdf',
    defaultMessage: 'Reading the PDF…'
  },
  preparingPage: {
    id: 'planLayer.preparingPage',
    defaultMessage: 'Preparing the page…'
  },
  pdfPassword: {
    id: 'planLayer.pdfPassword',
    defaultMessage:
      'This PDF is protected with a password. Save a copy without one and try again.'
  },
  pdfUnreadable: {
    id: 'planLayer.pdfUnreadable',
    defaultMessage: "This PDF couldn't be read. Try exporting it again."
  },
  imageUnreadable: {
    id: 'planLayer.imageUnreadable',
    defaultMessage: "This image couldn't be loaded, so it can't be aligned."
  },
  refused: {
    id: 'planLayer.refused',
    defaultMessage: "The image couldn't be moved. Try again."
  }
});

export function planMessage(key) {
  const { id, defaultMessage } = planMessages[key];
  const catalog = MESSAGES[getActiveLocale()] || MESSAGES.en;
  return catalog[id] || defaultMessage;
}
