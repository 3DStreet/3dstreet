import PropTypes from 'prop-types';
import { FormattedMessage, useIntl } from 'react-intl';
import { duplicateStripeAsShape } from '../../lib/stripeToShape.js';

/** Copies one lane line of a street segment into a drawn line. */
const DuplicateStripeButton = ({ entity, componentName }) => {
  const intl = useIntl();
  return (
    <button
      type="button"
      className="generator-detach-all"
      title={intl.formatMessage({
        id: 'striping.duplicateAsShapeTitle',
        defaultMessage:
          'Copy this line into a shape in the same place, which you can extend, bend and restyle. The street keeps its own line.'
      })}
      onClick={(event) => {
        event.stopPropagation();
        duplicateStripeAsShape(entity, componentName);
      }}
    >
      <FormattedMessage
        id="striping.duplicateAsShape"
        defaultMessage="Duplicate as Shape"
      />
    </button>
  );
};

DuplicateStripeButton.propTypes = {
  entity: PropTypes.object.isRequired,
  componentName: PropTypes.string.isRequired
};

export default DuplicateStripeButton;
