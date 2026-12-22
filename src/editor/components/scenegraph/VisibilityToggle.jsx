import PropTypes from 'prop-types';
import { useIntl } from 'react-intl';
import { faEye, faEyeSlash } from '@fortawesome/free-solid-svg-icons';
import { AwesomeIcon } from '../elements/AwesomeIcon';

/**
 * A scene graph row's eye, in the row's badge bar. Revealed on hover, except a
 * hidden entity's slashed eye, which stays visible as the row's state.
 */
const VisibilityToggle = ({ entity }) => {
  const intl = useIntl();
  const visible = entity.object3D.visible;

  const toggle = (event) => {
    // The eye is inside the clickable row: don't also select or focus it.
    event.stopPropagation();
    AFRAME.INSPECTOR.execute('entityupdate', {
      entity,
      component: 'visible',
      value: !entity.object3D.visible
    });
  };

  return (
    <button
      type="button"
      title={intl.formatMessage({
        id: 'entity.toggleVisibility',
        defaultMessage: 'Toggle entity visibility'
      })}
      className={
        'entityVisibilityToggle' + (visible ? '' : ' is-entity-hidden')
      }
      onClick={toggle}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <AwesomeIcon icon={visible ? faEye : faEyeSlash} size={12} />
    </button>
  );
};

VisibilityToggle.propTypes = {
  entity: PropTypes.object.isRequired
};

export default VisibilityToggle;
