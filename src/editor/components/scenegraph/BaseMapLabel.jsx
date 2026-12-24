import PropTypes from 'prop-types';
import { FormattedMessage, useIntl } from 'react-intl';
import { faBan } from '@fortawesome/free-solid-svg-icons';
import { AwesomeIcon } from '../elements/AwesomeIcon';
import { NO_BASE_MAP, currentBaseMap } from '../../lib/geo/baseMaps.js';

/**
 * The base map's icon and name, as EntityLabel shows an entity's. The icon is
 * the map's picture from the Geospatial panel.
 */
const BaseMapLabel = ({ geo }) => {
  const intl = useIntl();
  const { value, thumb, name } = currentBaseMap(geo);
  return (
    <span className="entityPrint">
      <span className="entityIcons">
        {thumb ? (
          <img className="baseMapThumb" src={thumb} alt="" />
        ) : (
          <AwesomeIcon icon={faBan} size={16} />
        )}
      </span>
      <span className="entityName">
        &nbsp;
        {value === NO_BASE_MAP ? (
          <FormattedMessage
            id="sceneGraph.baseMapNone"
            defaultMessage="Base map: None"
          />
        ) : (
          <FormattedMessage
            id="sceneGraph.baseMap"
            defaultMessage="Base map: {name}"
            values={{ name: intl.formatMessage(name) }}
          />
        )}
      </span>
    </span>
  );
};

BaseMapLabel.propTypes = { geo: PropTypes.object.isRequired };

export default BaseMapLabel;
