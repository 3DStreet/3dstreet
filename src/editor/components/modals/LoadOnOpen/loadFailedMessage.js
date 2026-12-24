import { defineMessages } from 'react-intl';

export const { loadFailed: loadFailedMessage } = defineMessages({
  loadFailed: {
    id: 'modal.loadFailed',
    defaultMessage:
      'Could not open this window. 3DStreet may have been updated: save your work, then reload the page.'
  }
});
