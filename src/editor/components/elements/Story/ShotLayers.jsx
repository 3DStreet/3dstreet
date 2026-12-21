import { useState } from 'react';
import PropTypes from 'prop-types';
import { FormattedMessage, defineMessages, useIntl } from 'react-intl';
import { faEyeSlash, faXmark } from '@fortawesome/free-solid-svg-icons';
import { setShotLayer } from '@/editor/lib/shots/shotActions.js';
import {
  describeShotLayers,
  hiddenByGroup,
  layerName,
  shotLayerOptions
} from '@/editor/lib/shots/shotLayerOptions.js';
import { ensureId, getEntityDisplayName } from '@/editor/lib/entity.jsx';
import { shotLayers } from '@/tested/shot-model.js';
import { Button } from '../Button';
import { AwesomeIcon } from '../AwesomeIcon';
import EntityLabel from '../../scenegraph/EntityLabel';
import { act } from './storyUi.js';
import styles from './Story.module.scss';

const messages = defineMessages({
  shown: { id: 'story.layerShown', defaultMessage: 'Shown' },
  hidden: { id: 'story.layerHidden', defaultMessage: 'Hidden' },
  asEdited: { id: 'story.layerAsEdited', defaultMessage: 'As edited' },
  asEditedTitle: {
    id: 'story.layerAsEditedTitle',
    defaultMessage: 'As you left it in the editor'
  },
  remove: {
    id: 'story.layerRemove',
    defaultMessage: 'Leave as edited in this shot'
  },
  search: { id: 'story.layerSearch', defaultMessage: 'Search layers' },
  hiddenByGroup: {
    id: 'story.layerHiddenByGroup',
    defaultMessage: 'Hidden with its group, {name}'
  }
});

const CHOICES = [
  { value: null, message: messages.asEdited, title: messages.asEditedTitle },
  { value: true, message: messages.shown },
  { value: false, message: messages.hidden }
];

const setLayer = (shot, el, shown) =>
  act('layer', () => setShotLayer(shot.id, ensureId(el), shown));

// Shown / Hidden, and in the picker also As edited.
const LayerChoice = ({ value, withAsEdited, onChange }) => {
  const intl = useIntl();
  return (
    <div className={styles.layerChoice} role="group">
      {CHOICES.filter((c) => withAsEdited || c.value !== null).map((c) => (
        <Button
          key={String(c.value)}
          variant="toolbtn"
          aria-pressed={value === c.value}
          title={c.title ? intl.formatMessage(c.title) : undefined}
          onClick={() => value !== c.value && onChange(c.value)}
        >
          {intl.formatMessage(c.message)}
        </Button>
      ))}
    </div>
  );
};
LayerChoice.propTypes = {
  value: PropTypes.bool,
  withAsEdited: PropTypes.bool,
  onChange: PropTypes.func.isRequired
};

// A group this shot hides hides what is in it, whatever the shot sets.
const GroupNote = ({ el, layers }) => {
  const group = el && hiddenByGroup(el, layers);
  if (!group) return null;
  return (
    <span className={styles.layerNote}>
      <AwesomeIcon icon={faEyeSlash} size={11} />{' '}
      <FormattedMessage
        {...messages.hiddenByGroup}
        values={{ name: getEntityDisplayName(group) }}
      />
    </span>
  );
};
GroupNote.propTypes = { el: PropTypes.object, layers: PropTypes.object };

// Every layer the shot can set, as the Scene tab lists them.
const LayerPicker = ({ shot }) => {
  const intl = useIntl();
  const [query, setQuery] = useState('');
  const layers = shotLayers(shot);
  const needle = query.trim().toLowerCase();
  const options = shotLayerOptions().filter(
    ({ el }) => !needle || layerName(el).toLowerCase().includes(needle)
  );
  const section = (name) => options.filter((o) => o.section === name);
  const rows = (list) =>
    list.map(({ el, depth }, i) => (
      <li
        key={el.id || `row-${i}`}
        className={styles.layerRow}
        style={{ paddingLeft: 4 + (needle ? 0 : depth * 14) }}
      >
        <span className={styles.layerName}>
          <EntityLabel entity={el} />
          <GroupNote el={el} layers={layers} />
        </span>
        <LayerChoice
          withAsEdited
          value={el.id && el.id in layers ? layers[el.id] : null}
          onChange={(shown) => setLayer(shot, el, shown)}
        />
      </li>
    ));
  const world = section('world');
  const userLayers = section('layers');
  return (
    <div className={styles.layerPicker}>
      <input
        type="search"
        className={styles.layerSearch}
        placeholder={intl.formatMessage(messages.search)}
        aria-label={intl.formatMessage(messages.search)}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {world.length > 0 && (
        <>
          <h4 className={styles.layerSection}>
            <FormattedMessage
              id="sceneGraph.worldHeading"
              defaultMessage="World"
            />
          </h4>
          <ul className={styles.layerList}>{rows(world)}</ul>
        </>
      )}
      <h4 className={styles.layerSection}>
        <FormattedMessage
          id="sceneGraph.layersHeading"
          defaultMessage="Layers"
        />
      </h4>
      {userLayers.length ? (
        <ul className={styles.layerList}>{rows(userLayers)}</ul>
      ) : (
        <p className={styles.hint}>
          <FormattedMessage
            id="story.layersNone"
            defaultMessage="No layers match."
          />
        </p>
      )}
    </div>
  );
};
LayerPicker.propTypes = { shot: PropTypes.object.isRequired };

/**
 * The layers a shot shows or hides while the shots play (docs/shots.md "Shot
 * layers"). Only what the shot sets is listed; the picker lists the rest.
 */
export const ShotLayers = ({ shot }) => {
  const intl = useIntl();
  const [picking, setPicking] = useState(false);
  const layers = shotLayers(shot);
  const entries = describeShotLayers(layers);
  return (
    <>
      <h3 className={styles.sectionTitle}>
        <FormattedMessage id="story.layers" defaultMessage="Layers" />
      </h3>
      <p className={styles.hint}>
        <FormattedMessage
          id="story.layersHint"
          defaultMessage="Show or hide layers in this shot, such as the map or a scan. They change when the shots play: use Play from here to see them."
        />
      </p>
      {entries.length > 0 && (
        <ul className={styles.layerList}>
          {entries.map(({ layerId, el, shown, missing }) => (
            <li key={layerId} className={styles.layerRow}>
              <span className={styles.layerName}>
                {missing ? (
                  <span className={styles.hint}>
                    <FormattedMessage
                      id="story.layerMissing"
                      defaultMessage="A layer that no longer exists"
                    />
                  </span>
                ) : (
                  <>
                    <EntityLabel entity={el} />
                    <GroupNote el={el} layers={layers} />
                  </>
                )}
              </span>
              {!missing && (
                <LayerChoice
                  value={shown}
                  onChange={(value) => setLayer(shot, el, value)}
                />
              )}
              <button
                type="button"
                className={styles.layerRemove}
                title={intl.formatMessage(messages.remove)}
                aria-label={intl.formatMessage(messages.remove)}
                onClick={() =>
                  act('layer', () => setShotLayer(shot.id, layerId, null))
                }
              >
                <AwesomeIcon icon={faXmark} size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        className={styles.addButton}
        aria-expanded={picking}
        onClick={() => setPicking(!picking)}
      >
        {picking ? (
          <FormattedMessage id="story.layersDone" defaultMessage="Done" />
        ) : (
          <FormattedMessage
            id="story.layersAdd"
            defaultMessage="+ Show or hide a layer"
          />
        )}
      </button>
      {picking && <LayerPicker shot={shot} />}
    </>
  );
};
ShotLayers.propTypes = { shot: PropTypes.object.isRequired };
