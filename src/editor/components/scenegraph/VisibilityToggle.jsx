import PropTypes from 'prop-types';
import { useIntl } from 'react-intl';
import { faEye, faEyeSlash } from '@fortawesome/free-solid-svg-icons';
import { useViewOnlyTip } from '@/editor/lib/useViewOnly';
import { AwesomeIcon } from '../elements/AwesomeIcon';

/**
 * A scene graph row's eye, in the row's badge bar. Revealed on hover, except a
 * hidden entity's slashed eye, which stays visible as the row's state. A row
 * that is not an entity of its own passes `visible` and `onToggle` instead.
 */
const VisibilityToggle = ({ entity, visible: visibleProp, onToggle }) => {
  const intl = useIntl();
  const viewOnlyTip = useViewOnlyTip();
  const visible = visibleProp ?? entity.object3D.visible;

  const toggle = (event) => {
    // The eye is inside the clickable row: don't also select or focus it.
    event.stopPropagation();
    if (viewOnlyTip) return;
    if (onToggle) {
      onToggle(!visible);
      return;
    }
    AFRAME.INSPECTOR.execute('entityupdate', {
      entity,
      component: 'visible',
      value: !visible
    });
  };

  return (
    <button
      type="button"
      // Not `disabled`: a click there would select the row instead.
      aria-disabled={!!viewOnlyTip || undefined}
      title={
        viewOnlyTip ||
        intl.formatMessage({
          id: 'entity.toggleVisibility',
          defaultMessage: 'Toggle entity visibility'
        })
      }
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
  entity: PropTypes.object,
  visible: PropTypes.bool,
  onToggle: PropTypes.func
};

export default VisibilityToggle;
