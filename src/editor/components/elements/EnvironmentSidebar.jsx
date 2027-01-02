import PropTypes from 'prop-types';
import { useEffect, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import PropertyRow from './PropertyRow';
import SelectWidget from '../widgets/SelectWidget';
import OpacitySliderRow from '../widgets/OpacitySliderRow';
import { LivingEnvironment } from './LivingControls';
import SunDial, { commitSun } from './SunDial/SunDial';
import Events from '../../lib/Events';
import { withBusyCursor } from '../../lib/busyCursor';

/** A preset brings its own sun: a custom one is dropped in the same undo step. */
async function choosePreset(entity, preset) {
  const update = (property, value) => [
    'entityupdate',
    {
      entity,
      component: 'street-environment',
      property,
      value,
      noSelectEntity: true
    }
  ];
  const updates = [update('preset', preset)];
  if (entity.getAttribute('street-environment').sunCustom) {
    updates.push(update('sunCustom', false));
  }
  // A preset can rebuild every material (foggy turns shadows off), which
  // freezes the page: the cursor has to be on screen before that starts.
  await withBusyCursor(async () => {
    AFRAME.INSPECTOR.execute('multi', updates);
    await entity.components['street-environment']?.whenSkySettles();
  });
}

/** The sky, sun and shadows of the scene (#environment). */
const EnvironmentSidebar = ({ entity }) => {
  const intl = useIntl();
  const [, forceUpdate] = useState({});

  useEffect(() => {
    const handle = (detail) => {
      if (
        detail.entity === entity &&
        detail.component === 'street-environment'
      ) {
        forceUpdate({});
      }
    };
    Events.on('entityupdate', handle);
    return () => Events.off('entityupdate', handle);
  }, [entity]);

  const component = entity.components?.['street-environment'];
  if (!component?.schema || !component.data) return null;

  return (
    <div className="geo-sidebar">
      <div className="geo-controls">
        <div className="details">
          <div className="propertyRow">
            <label
              htmlFor="street-environment:preset"
              className="text"
              style={{ textTransform: 'none' }}
            >
              <FormattedMessage
                id="geoSidebar.preset"
                defaultMessage="Preset"
              />
            </label>
            <SelectWidget
              id="street-environment:preset"
              name="preset"
              options={component.schema.preset.oneOf}
              value={component.data.preset}
              onChange={(name, value) => choosePreset(entity, value)}
            />
          </div>
          <PropertyRow
            key="background"
            name="background"
            label={intl.formatMessage({
              id: 'geoSidebar.background',
              defaultMessage: 'Background'
            })}
            schema={component.schema['background']}
            data={component.data['background']}
            componentname="street-environment"
            isSingle={false}
            entity={entity}
            noSelectEntity={true}
          />
          {component.data.background === 'color' && (
            <PropertyRow
              key="backgroundColor"
              name="backgroundColor"
              label={intl.formatMessage({
                id: 'geoSidebar.backgroundColor',
                defaultMessage: 'Background Color'
              })}
              schema={component.schema['backgroundColor']}
              data={component.data['backgroundColor']}
              componentname="street-environment"
              isSingle={false}
              entity={entity}
              noSelectEntity={true}
            />
          )}
          <SunDial entity={entity} />
          <OpacitySliderRow
            id="street-environment-shadow-strength"
            label={intl.formatMessage({
              id: 'geoSidebar.photoShadowStrength',
              defaultMessage: 'Photo Shadow Strength (%)'
            })}
            min={0}
            max={100}
            step={1}
            value={Math.round(component.data.shadowStrength * 100)}
            onCommit={(value) =>
              AFRAME.INSPECTOR.execute('entityupdate', {
                entity: entity,
                component: 'street-environment',
                property: 'shadowStrength',
                value: value / 100,
                noSelectEntity: true
              })
            }
            showNumberInput
          />
          <LivingEnvironment
            night={component.data.preset === 'night'}
            onSetSun={(sun) => {
              if (sun.night) return choosePreset(entity, 'night');
              if (component.data.preset !== 'night') {
                return commitSun(entity, sun);
              }
              return withBusyCursor(async () => {
                commitSun(entity, sun, 'day');
                await component.whenSkySettles();
              });
            }}
          />
        </div>
      </div>
    </div>
  );
};

EnvironmentSidebar.propTypes = {
  entity: PropTypes.object.isRequired
};

export default EnvironmentSidebar;
