import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { FormattedMessage, defineMessages, useIntl } from 'react-intl';
import Collapsible from '../Collapsible';
import NumberWidget from '../widgets/NumberWidget';
import useEntityUpdates from './useEntityUpdates';
import useStore from '@/store.js';
import { parseLength, toDisplay, toMetres } from '../../lib/lengthUnits.js';
import { measureModel, resizeModel, sizeOf } from '../../lib/realSize.js';
import { hasTransformMarker } from '../../lib/transformGuard.js';

const labels = defineMessages({
  width: { id: 'modelSize.width', defaultMessage: 'Width' },
  height: { id: 'modelSize.height', defaultMessage: 'Height' },
  depth: { id: 'modelSize.depth', defaultMessage: 'Depth' }
});

// A drag stops here: a model scaled to nothing has no size to scale back from.
const MIN_SIZE = 0.001;

const MODEL_COMPONENTS = ['gltf-model', 'gltf-part'];

/** Only a model can be sized here: a primitive's lengths are its geometry's. */
export function hasModelSize(entity) {
  return (
    MODEL_COMPONENTS.some((name) => entity.components?.[name]) &&
    !entity.components.geometry &&
    !hasTransformMarker(entity, 'data-transform-no-scale')
  );
}

/**
 * A model's real width, height and depth (#2205). Typing or dragging one
 * scales the whole model in proportion, on its base.
 */
const ModelSizeSection = ({ entity }) => {
  const intl = useIntl();
  const units = useStore((s) => s.unitsPreference) || 'metric';
  useEntityUpdates(entity, ['scale']);
  // Measuring can walk every vertex, so it runs once per loaded model; the
  // box is in the entity's own frame, which no move or resize changes.
  const [box, setBox] = useState(null);
  useEffect(() => {
    const measure = () => setBox(measureModel(entity));
    const onLoaded = (event) => {
      if (event.target === entity) measure();
    };
    measure();
    entity.addEventListener('model-loaded', onLoaded);
    return () => entity.removeEventListener('model-loaded', onLoaded);
  }, [entity]);

  if (!box) return null;
  const size = sizeOf(box, entity.object3D.scale);

  return (
    <div className="details">
      <Collapsible sectionKey="model-size">
        <div className="componentHeader collapsible-header">
          <span className="componentTitle">
            <span>
              <FormattedMessage id="modelSize.title" defaultMessage="Size" />
            </span>
          </span>
        </div>
        <div className="collapsible-content">
          <div className="propertyRow model-size-row">
            {['width', 'height', 'depth'].map((name) => (
              <div className="model-size-field" key={name}>
                <label htmlFor={`model-size:${name}`}>
                  {intl.formatMessage(labels[name])}
                </label>
                <NumberWidget
                  id={`model-size:${name}`}
                  name={name}
                  value={toDisplay(size[name], units)}
                  min={MIN_SIZE}
                  precision={2}
                  unit={units === 'imperial' ? 'ft' : 'm'}
                  revertEmpty
                  parse={(text) => {
                    const value = parseLength(text, units);
                    return value > 0 ? value : NaN;
                  }}
                  onChange={(_name, value) =>
                    resizeModel(entity, box, name, toMetres(value, units))
                  }
                />
              </div>
            ))}
          </div>
          <p className="group-origin-hint">
            <FormattedMessage
              id="modelSize.hint"
              defaultMessage="Changing one dimension scales the whole model in proportion. Its base stays in place."
            />
          </p>
        </div>
      </Collapsible>
    </div>
  );
};

ModelSizeSection.propTypes = { entity: PropTypes.object.isRequired };

export default ModelSizeSection;
