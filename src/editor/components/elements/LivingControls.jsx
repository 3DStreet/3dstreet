import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import { useStore } from 'zustand';
import {
  CITY_DEFAULTS,
  citySettings,
  setDisplay
} from '../../../living/settings.js';
import BooleanWidget from '../widgets/BooleanWidget';
import SelectWidget from '../widgets/SelectWidget';
import styles from './GeoPanel/GeoPanel.module.scss';

const labels = defineMessages({
  buildings: { id: 'living.buildings', defaultMessage: 'Buildings' },
  facades: { id: 'living.facades', defaultMessage: 'Facade detail' },
  trees: { id: 'living.trees', defaultMessage: 'Trees' },
  labels: { id: 'living.labels', defaultMessage: 'Place labels' },
  shadows: { id: 'living.shadows', defaultMessage: 'City shadows' },
  fineShadows: {
    id: 'living.fineShadows',
    defaultMessage: 'High-resolution shadows'
  },
  occlusion: { id: 'living.occlusion', defaultMessage: 'Ambient occlusion' },
  reflections: {
    id: 'living.reflections',
    defaultMessage: 'Water reflections'
  },
  lights: { id: 'living.lights', defaultMessage: 'Night lighting' },
  traffic: { id: 'living.traffic', defaultMessage: 'Animated traffic' },
  winter: { id: 'living.winter', defaultMessage: 'Winter' },
  spring: { id: 'living.spring', defaultMessage: 'Spring' },
  summer: { id: 'living.summer', defaultMessage: 'Summer' },
  autumn: { id: 'living.autumn', defaultMessage: 'Autumn' },
  dry: { id: 'living.dry', defaultMessage: 'Dry' },
  wet: { id: 'living.wet', defaultMessage: 'Wet' },
  snow: { id: 'living.snow', defaultMessage: 'Snow' },
  season: { id: 'living.season', defaultMessage: 'Season' },
  surface: { id: 'living.surface', defaultMessage: 'Surfaces' }
});

export function LivingDisplay() {
  const intl = useIntl();
  const { active, display } = useStore(citySettings);
  if (!active) return null;
  return (
    <div className={styles.cityOptions}>
      <div className={styles.cityHeading}>
        <strong>
          <FormattedMessage id="living.details" defaultMessage="City detail" />
        </strong>
        <button
          className={styles.textLink}
          type="button"
          onClick={() => setDisplay(CITY_DEFAULTS)}
        >
          <FormattedMessage id="living.reset" defaultMessage="Reset defaults" />
        </button>
      </div>
      {Object.keys(CITY_DEFAULTS).map((name) => {
        if (name === 'fineShadows' && !display.shadows) return null;
        if (name === 'facades' && !display.buildings) return null;
        return (
          <div key={name} className={'propertyRow ' + styles.cityRow}>
            <label htmlFor={'living-' + name}>
              {intl.formatMessage(labels[name])}
            </label>
            <BooleanWidget
              id={'living-' + name}
              name={name}
              value={display[name]}
              onChange={(key, value) =>
                setDisplay({ ...display, [key]: value })
              }
            />
          </div>
        );
      })}
      <p>
        <FormattedMessage
          id="living.device"
          defaultMessage="Saved on this device. Adjust sun and weather in Environment."
        />
      </p>
    </div>
  );
}

const options = {
  season: ['winter', 'spring', 'summer', 'autumn'],
  surface: ['dry', 'wet', 'snow']
};
export function LivingEnvironment() {
  const intl = useIntl();
  const settings = useStore(citySettings);
  if (!settings.active) return null;
  return (
    <div className={styles.cityOptions + ' ' + styles.cityEnvironment}>
      <strong>
        <FormattedMessage
          id="living.environment"
          defaultMessage="Living Cities"
        />
      </strong>
      {Object.entries(options).map(([name, choices]) => (
        <div className="propertyRow" key={name}>
          <label className="text" htmlFor={'living-' + name}>
            {intl.formatMessage(labels[name])}
          </label>
          <SelectWidget
            id={'living-' + name}
            name={name}
            options={choices}
            value={settings[name]}
            formatOptionLabel={({ value }) => intl.formatMessage(labels[value])}
            onChange={(key, value) => citySettings.setState({ [key]: value })}
          />
        </div>
      ))}
      <p>
        <FormattedMessage
          id="living.preview"
          defaultMessage="Season and surfaces preview the city for this session. The scene preset and sun dial control its lighting."
        />
      </p>
    </div>
  );
}
