import PropTypes from 'prop-types';
import { useEffect, useState } from 'react';
import { FormattedMessage, defineMessages, useIntl } from 'react-intl';
import Events from '../../lib/Events';
import { unpinPlan } from '../../lib/planLayer.js';
import { planMessage } from '../../lib/planMessages.js';
import usePlanAlignStore from '../../state/planAlignStore.js';
import OpacitySliderRow from '../widgets/OpacitySliderRow';
import { Button } from '../elements';
import FeaturedComponents from './FeaturedComponents';
import PanelFooter from './PanelFooter';
import PropertyRow from './PropertyRow';

const messages = defineMessages({
  heading: { id: 'planLayer.heading', defaultMessage: 'Heading (°)' },
  elevation: { id: 'planLayer.elevation', defaultMessage: 'Elevation (m)' }
});

const FLATTEN = [
  { value: 'geo-flatten', label: 'Flatten Terrain', attrValue: 'mode: mesh' }
];

/** Properties of a plan layer: an image pinned to the map (#2278). */
const PlanLayerSidebar = ({ entity }) => {
  const intl = useIntl();
  const [, forceUpdate] = useState({});
  const start = usePlanAlignStore((state) => state.start);

  useEffect(() => {
    const onUpdate = (detail) => detail.entity === entity && forceUpdate({});
    Events.on('entityupdate', onUpdate);
    return () => Events.off('entityupdate', onUpdate);
  }, [entity]);

  const component = entity.components?.['plan-layer'];
  if (!component?.data) return null;
  const opacity = entity.getAttribute('material')?.opacity ?? 1;

  return (
    <div className="geo-sidebar">
      <div className="geo-controls">
        <div className="details">
          <OpacitySliderRow
            id="plan-layer-opacity"
            label={intl.formatMessage({
              id: 'geoDataLayers.opacity',
              defaultMessage: 'Opacity (%)'
            })}
            min={0}
            max={100}
            step={1}
            value={Math.round(opacity * 100)}
            onCommit={(value) =>
              AFRAME.INSPECTOR.execute('entityupdate', {
                entity,
                component: 'material',
                property: 'opacity',
                value: value / 100,
                noSelectEntity: true
              })
            }
            showNumberInput
          />
          {Object.keys(messages).map((name) => (
            <PropertyRow
              key={name}
              name={name}
              label={intl.formatMessage(messages[name])}
              schema={component.schema[name]}
              data={component.data[name]}
              componentname="plan-layer"
              isSingle={false}
              entity={entity}
              noSelectEntity={true}
            />
          ))}
          <div style={{ display: 'flex', gap: '8px', padding: '8px 0' }}>
            <Button variant="toolbtn" onClick={() => start(entity.id)}>
              <FormattedMessage
                id="planLayer.realign"
                defaultMessage="Align again"
              />
            </Button>
            <Button
              variant="toolbtn"
              onClick={() => {
                if (!unpinPlan(entity)) {
                  STREET.notify.errorMessage(planMessage('refused'));
                }
              }}
            >
              <FormattedMessage
                id="planLayer.unpin"
                defaultMessage="Unpin from map"
              />
            </Button>
          </div>
          <FeaturedComponents entity={entity} only={['geo-flatten']} />
          <PanelFooter entity={entity} addComponents={FLATTEN} />
        </div>
      </div>
    </div>
  );
};

PlanLayerSidebar.propTypes = { entity: PropTypes.object.isRequired };

export default PlanLayerSidebar;
