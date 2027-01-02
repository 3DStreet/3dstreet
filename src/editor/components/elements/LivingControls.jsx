import { useState } from 'react';
import PropTypes from 'prop-types';
import {
  cityInstant,
  cityTime,
  foliageAtDate,
  sunAtTime
} from '../../../living/solar.js';
import { MIN_SUN_ELEVATION } from '../../../tested/sun-direction.js';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import { useStore } from 'zustand';
import {
  CITY_DEFAULTS,
  citySettings,
  fullDetail,
  setDisplay
} from '../../../living/settings.js';
import { Button } from './Button';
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
  skyline: { id: 'living.skyline', defaultMessage: 'Distant skyline' },
  depthOfField: {
    id: 'living.depthOfField',
    defaultMessage: 'Depth of field'
  },
  bloom: { id: 'living.bloom', defaultMessage: 'Bloom' },
  sharpen: { id: 'living.sharpen', defaultMessage: 'Sharpen detail' },
  lights: { id: 'living.lights', defaultMessage: 'Night lighting' },
  wind: { id: 'living.wind', defaultMessage: 'Tree and water motion' },
  traffic: { id: 'living.traffic', defaultMessage: 'Animated traffic' },
  auto: { id: 'living.byDate', defaultMessage: 'By date' },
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

export function LivingBeta() {
  return (
    <span className={styles.cityBeta}>
      <FormattedMessage id="living.beta" defaultMessage="Beta" />
    </span>
  );
}

export function LivingDisplay() {
  const intl = useIntl();
  const { active, built, display } = useStore(citySettings);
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
          onClick={() => setDisplay(fullDetail(display))}
        >
          <FormattedMessage
            id="living.fullDetail"
            defaultMessage="Full detail"
          />
        </button>
        <button
          className={styles.textLink}
          type="button"
          onClick={() => setDisplay(CITY_DEFAULTS)}
        >
          <FormattedMessage id="living.reset" defaultMessage="Reset defaults" />
        </button>
      </div>
      {built && (
        <p>
          <FormattedMessage
            id="living.mapBuilt"
            defaultMessage="Map built {date}"
            values={{
              date: (
                <time dateTime={built}>
                  {intl.formatDate(built, {
                    dateStyle: 'medium',
                    timeZone: 'UTC'
                  })}
                </time>
              )
            }}
          />
        </p>
      )}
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
  season: ['auto', 'winter', 'spring', 'summer', 'autumn'],
  surface: ['dry', 'wet', 'snow']
};
function CitySun({ city, origin, night, onSetSun }) {
  const [local, setLocal] = useState(
    () =>
      citySettings.getState().solar[night ? 'night' : 'day']?.local ??
      cityTime(Date.now(), city.timeZone)
  );
  const ms = cityInstant(local, city.timeZone);
  const sun =
    ms === null ? null : sunAtTime(ms, origin.latitude, origin.longitude);
  const dark = sun && sun.elevation < 0;
  const low = sun && !dark && sun.elevation < MIN_SUN_ELEVATION;
  async function apply() {
    const time = {
      local,
      night: dark,
      altitude: sun.elevation,
      moon: sun.moon,
      foliage: foliageAtDate(local),
      azimuth: sun.azimuth,
      elevation: Math.max(sun.elevation, MIN_SUN_ELEVATION),
      hour: Number(local.slice(11, 13)) + Number(local.slice(14, 16)) / 60
    };
    // Keep the two sessions independent. Undoing a day/night preset change
    // should also restore the previous window-lighting hour.
    citySettings.setState(({ solar }) => ({
      solar: { ...solar, [dark ? 'night' : 'day']: time }
    }));
    await onSetSun(time);
  }
  return (
    <div className={styles.citySun}>
      <label htmlFor="living-time">
        <FormattedMessage
          id="living.time"
          defaultMessage="Local date and time in {city}"
          values={{ city: city.name }}
        />
      </label>
      <input
        id="living-time"
        type="datetime-local"
        value={local}
        onChange={(e) => setLocal(e.currentTarget.value)}
      />
      {ms === null && (
        <span role="status">
          <FormattedMessage
            id="living.invalidTime"
            defaultMessage="Enter a valid local time."
          />
        </span>
      )}
      {low && (
        <span role="status">
          <FormattedMessage
            id="living.lowSun"
            defaultMessage="The sun dial stops at 10° above the horizon."
          />
        </span>
      )}
      <Button
        type="button"
        disabled={!sun}
        variant="toolbtn"
        className={styles.fullButton}
        onClick={apply}
      >
        {dark ? (
          <FormattedMessage
            id="living.setNight"
            defaultMessage="Use Night preset"
          />
        ) : night ? (
          <FormattedMessage
            id="living.setDay"
            defaultMessage="Use Day preset and set sun"
          />
        ) : (
          <FormattedMessage id="living.setSun" defaultMessage="Set scene sun" />
        )}
      </Button>
    </div>
  );
}
CitySun.propTypes = {
  city: PropTypes.object.isRequired,
  origin: PropTypes.object.isRequired,
  night: PropTypes.bool.isRequired,
  onSetSun: PropTypes.func.isRequired
};

export function LivingEnvironment({ night, onSetSun }) {
  const intl = useIntl();
  const settings = useStore(citySettings);
  if (!settings.active) return null;
  return (
    <div className={styles.cityOptions}>
      <strong>
        <FormattedMessage
          id="living.environment"
          defaultMessage="Living Cities"
        />
        <LivingBeta />
      </strong>
      {settings.origin && settings.city && (
        <CitySun
          key={settings.city.name + night}
          city={settings.city}
          origin={settings.origin}
          night={night}
          onSetSun={onSetSun}
        />
      )}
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

LivingEnvironment.propTypes = {
  night: PropTypes.bool,
  onSetSun: PropTypes.func
};
