/* global AFRAME */
import PropTypes from 'prop-types';
import { defineMessages, useIntl } from 'react-intl';
import LengthPropertyRow from './LengthPropertyRow';
import { LineOption, RoadColorButtons, lineLabels } from './LinePaint';
import ColorWidget from '../widgets/ColorWidget';
import SelectWidget from '../widgets/SelectWidget';
import {
  LINE_PRESETS,
  patternHasDashes,
  patternIsDouble
} from '@/tested/paint-line.js';
import {
  HATCHED,
  resolveStriping,
  stripingBaseColor,
  stripingFor
} from '@/tested/street-striping.js';

const messages = defineMessages({
  side: { id: 'striping.side', defaultMessage: 'Side' },
  left: { id: 'striping.side.left', defaultMessage: 'Left' },
  right: { id: 'striping.side.right', defaultMessage: 'Right' },
  none: { id: 'striping.none', defaultMessage: 'None' },
  hatched: { id: 'striping.hatched', defaultMessage: 'Hatched' }
});

const HEX_COLOR = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

/**
 * Body of a street segment's Striping section: the line picker, colors and
 * lengths of a drawn line's Style section, over one street-generated-striping
 * instance (`name`). Every choice is one undo step.
 */
const StripingControls = ({ entity, name, data }) => {
  const intl = useIntl();
  const t = (m) => intl.formatMessage(m);
  const schema = AFRAME.components['street-generated-striping'].schema;
  const line = resolveStriping(data);
  const hatched = data.striping === HATCHED;
  const color = data.color || stripingBaseColor(data.striping);
  const picked = line
    ? line.custom
      ? 'custom'
      : line.line
    : hatched
      ? HATCHED
      : 'none';

  const write = (values) => {
    const writes = Object.entries(values)
      .filter(([property, value]) => data[property] !== value)
      .map(([property, value]) => [
        'entityupdate',
        { entity, component: name, property, value }
      ]);
    if (writes.length) AFRAME.INSPECTOR.execute('multi', writes);
  };

  // A drag in the color picker reports every shade. To merge into one undo step
  // its writes share a key and always name the same properties.
  const writeColor = (values) => {
    const entries = Object.entries(values);
    if (entries.every(([property, value]) => data[property] === value)) return;
    AFRAME.INSPECTOR.execute(
      'multi',
      entries.map(([property, value]) => [
        'entityupdate',
        {
          entity,
          component: name,
          property,
          value,
          mergeKey: 'striping-color'
        }
      ])
    );
  };

  const onPick = (_name, id) => {
    if (id === 'custom') return;
    if (LINE_PRESETS[id]) {
      // The picked line as named: no lengths or swapped sides left over.
      write({ ...stripingFor(id, color), dash: 0, gap: 0, facing: 0 });
    } else {
      write({
        striping: id,
        color: color === stripingBaseColor(id) ? '' : color
      });
    }
  };

  const onColor = (value) => {
    // The text field reports every key: wait for a whole color, or a cleared
    // field would count as white and refill under the user's typing.
    if (!HEX_COLOR.test(value)) return;
    writeColor(
      line
        ? { ...stripingFor(line.line, value), facing: 0 }
        : { color: value === stripingBaseColor(HATCHED) ? '' : value }
    );
  };

  const selectRow = (id, label, props) => (
    <div className="compact-row">
      <label className="compact-label" htmlFor={`${name}:${id}`}>
        {label}
      </label>
      <SelectWidget id={`${name}:${id}`} name={id} {...props} />
    </div>
  );
  // The schema's 0 means the style's own length, so show that length.
  const lengthRow = (property, label, value) => (
    <LengthPropertyRow
      key={property}
      name={property}
      label={t(label)}
      schema={schema[property]}
      data={value}
      componentname={name}
      entity={entity}
    />
  );

  return (
    <>
      {selectRow('striping', t(lineLabels.linePattern), {
        value: picked,
        options: [
          'none',
          ...Object.keys(LINE_PRESETS),
          HATCHED,
          ...(picked === 'custom' ? ['custom'] : [])
        ],
        formatOptionLabel: ({ value }) =>
          messages[value] ? (
            t(messages[value])
          ) : (
            <LineOption line={value} pattern={line?.pattern} color={color} />
          ),
        onChange: onPick
      })}
      {picked !== 'none' &&
        selectRow('side', t(messages.side), {
          value: data.side,
          options: ['left', 'right'],
          formatOptionLabel: ({ value }) => t(messages[value]),
          onChange: (_name, side) => write({ side })
        })}
      {picked !== 'none' && (
        <>
          <div className="compact-row">
            <label className="compact-label" htmlFor={`${name}:color`}>
              {t(lineLabels.lineColor)}
            </label>
            <ColorWidget
              id={`${name}:color`}
              name="color"
              value={color}
              onChange={(_name, value) => onColor(value)}
            />
          </div>
          <RoadColorButtons value={color} onPick={onColor} />
        </>
      )}
      {line && lengthRow('width', lineLabels.lineWidth, line.width)}
      {line &&
        patternIsDouble(line.pattern) &&
        lengthRow('spacing', lineLabels.lineSpacing, line.spacing)}
      {line &&
        patternHasDashes(line.pattern) && [
          lengthRow('dash', lineLabels.lineDash, line.dash),
          lengthRow('gap', lineLabels.lineGap, line.gap)
        ]}
    </>
  );
};

StripingControls.propTypes = {
  entity: PropTypes.object.isRequired,
  name: PropTypes.string.isRequired,
  data: PropTypes.object.isRequired
};

export default StripingControls;
