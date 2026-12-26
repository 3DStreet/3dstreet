import PropTypes from 'prop-types';
import { FormattedMessage } from 'react-intl';
import BooleanWidget from '../widgets/BooleanWidget';
import LengthPropertyRow from './LengthPropertyRow';
import useEntityUpdates from './useEntityUpdates';
import { isTransformLocked } from '../../lib/transformLock.js';
import {
  canAnchorBase,
  lengthProperties,
  lengthScale,
  setBaseAnchor
} from '../../lib/realSize.js';

// The geometry section's curated rows (#2205): a primitive's lengths at their
// real size in the user's units, and whether it stands on its base.

const GeometryLengthRow = ({ entity, name, schema, value }) => {
  useEntityUpdates(entity, ['scale']);
  const { primitive } = entity.getAttribute('geometry');
  return (
    <LengthPropertyRow
      entity={entity}
      componentname="geometry"
      name={name}
      schema={schema}
      data={value}
      scale={lengthScale(primitive, name, entity.object3D.scale) ?? 1}
    />
  );
};

GeometryLengthRow.propTypes = {
  entity: PropTypes.object.isRequired,
  name: PropTypes.string.isRequired,
  schema: PropTypes.object.isRequired,
  value: PropTypes.number
};

const renderLength = ({ entity, name, schema, value }) => (
  <GeometryLengthRow
    entity={entity}
    name={name}
    schema={schema}
    value={value}
  />
);

/** Component's `propertyRenderers` for a geometry: its lengths. */
export function geometryPropertyRenderers(entity) {
  const primitive = entity.getAttribute('geometry')?.primitive;
  return Object.fromEntries(
    lengthProperties(primitive).map((name) => [name, renderLength])
  );
}

export const GeometrySectionControls = ({ entity }) => {
  useEntityUpdates(entity, ['scale', 'geometry', 'base-anchor']);
  const primitive = entity.getAttribute('geometry')?.primitive;
  const stretched = lengthProperties(primitive).some(
    (name) => lengthScale(primitive, name, entity.object3D.scale) === null
  );
  const showAnchor =
    canAnchorBase(entity) &&
    !entity.hasAttribute('data-no-transform') &&
    !isTransformLocked(entity);

  return (
    <>
      {showAnchor && (
        <div className="detailed">
          <div className="propertyRow">
            <label
              className="text"
              htmlFor="geometry-base-anchor"
              style={{ textTransform: 'none' }}
            >
              <FormattedMessage
                id="geometrySection.anchorBase"
                defaultMessage="Fixed base"
              />
            </label>
            <BooleanWidget
              id="geometry-base-anchor"
              name="base-anchor"
              value={entity.hasAttribute('base-anchor')}
              onChange={(_name, value) => setBaseAnchor(entity, value)}
            />
          </div>
        </div>
      )}
      {stretched && (
        <p className="group-origin-hint">
          <FormattedMessage
            id="geometrySection.stretched"
            defaultMessage="This shape is stretched by an uneven scale, so its radius is shown before scaling."
          />
        </p>
      )}
    </>
  );
};

GeometrySectionControls.propTypes = { entity: PropTypes.object.isRequired };
