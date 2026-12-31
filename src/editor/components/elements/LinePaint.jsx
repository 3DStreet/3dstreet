import PropTypes from 'prop-types';
import { defineMessages, useIntl } from 'react-intl';
import { ROAD_WHITE, ROAD_YELLOW } from '@/tested/paint-line.js';

// The parts of the road paint controls that a drawn line's Style section and a
// street segment's Striping section share.

export const lineLabels = defineMessages({
  closed: { id: 'shapeSidebar.closed', defaultMessage: 'Closed' },
  lineColor: { id: 'shapeSidebar.lineColor', defaultMessage: 'Line color' },
  lineWidth: { id: 'shapeSidebar.lineWidth', defaultMessage: 'Line width' },
  lineType: { id: 'shapeSidebar.lineType', defaultMessage: 'Line type' },
  linePattern: { id: 'shapeSidebar.linePattern', defaultMessage: 'Line' },
  lineDash: { id: 'shapeSidebar.lineDash', defaultMessage: 'Dash length' },
  lineGap: { id: 'shapeSidebar.lineGap', defaultMessage: 'Gap length' },
  lineSpacing: {
    id: 'shapeSidebar.lineSpacing',
    defaultMessage: 'Line spacing'
  },
  lineOffset: { id: 'shapeSidebar.lineOffset', defaultMessage: 'Side offset' },
  lineDashStart: {
    id: 'shapeSidebar.lineDashStart',
    defaultMessage: 'Dash start'
  }
});

const linePatternNames = defineMessages({
  solid: { id: 'shapeSidebar.linePattern.solid', defaultMessage: 'Solid' },
  dashed: { id: 'shapeSidebar.linePattern.dashed', defaultMessage: 'Dashed' },
  'short-dashed': {
    id: 'shapeSidebar.linePattern.shortDashed',
    defaultMessage: 'Short dashed'
  },
  double: {
    id: 'shapeSidebar.linePattern.double',
    defaultMessage: 'Double'
  },
  'solid-dashed': {
    id: 'shapeSidebar.linePattern.solidDashed',
    defaultMessage: 'Solid + dashed'
  },
  'dashed-solid': {
    id: 'shapeSidebar.linePattern.dashedSolid',
    defaultMessage: 'Dashed + solid'
  },
  'double-dashed': {
    id: 'shapeSidebar.linePattern.doubleDashed',
    defaultMessage: 'Double dashed'
  },
  custom: {
    id: 'shapeSidebar.linePattern.custom',
    defaultMessage: 'Custom dashes'
  }
});

const roadColorNames = defineMessages({
  white: { id: 'shapeSidebar.roadWhite', defaultMessage: 'Road white' },
  yellow: { id: 'shapeSidebar.roadYellow', defaultMessage: 'Road yellow' }
});

export const SWATCH_BACKGROUND = '#555';

// A small picture of each line for its dropdown option: strips seen from
// above, running up the swatch, left strip first.
const LINE_SWATCHES = {
  solid: [''],
  dashed: ['7 5'],
  'short-dashed': ['3 3'],
  double: ['', ''],
  'solid-dashed': ['', '7 5'],
  'dashed-solid': ['7 5', ''],
  'double-dashed': ['7 5', '7 5']
};

const LineSwatch = ({ line, color }) => {
  const strips = LINE_SWATCHES[line];
  return (
    <svg
      className="surface-swatch"
      viewBox="0 0 20 20"
      aria-hidden="true"
      style={{ background: SWATCH_BACKGROUND }}
    >
      {strips.map((dashes, i) => {
        const x = strips.length > 1 ? 7 + i * 6 : 10;
        return (
          <path
            key={i}
            d={`M${x} 20 V0`}
            stroke={color}
            strokeWidth="3"
            strokeDasharray={dashes || undefined}
          />
        );
      })}
    </svg>
  );
};

LineSwatch.propTypes = {
  line: PropTypes.string.isRequired,
  color: PropTypes.string.isRequired
};

/**
 * One choice of the line picker: a LINE_PRESETS id, or `custom`, which shows
 * the strips of `pattern`.
 */
export const LineOption = ({ line, pattern, color }) => {
  const intl = useIntl();
  return (
    <span className="surface-option">
      <LineSwatch line={line === 'custom' ? pattern : line} color={color} />
      {intl.formatMessage(linePatternNames[line])}
    </span>
  );
};

LineOption.propTypes = {
  line: PropTypes.string.isRequired,
  pattern: PropTypes.string,
  color: PropTypes.string.isRequired
};

/** The two road paint colors, as buttons. */
export const RoadColorButtons = ({ value, onPick }) => {
  const intl = useIntl();
  return (
    <div className="road-colors">
      {[
        [ROAD_WHITE, roadColorNames.white],
        [ROAD_YELLOW, roadColorNames.yellow]
      ].map(([color, name]) => {
        const label = intl.formatMessage(name);
        return (
          <button
            key={color}
            type="button"
            className="road-color"
            style={{ background: color }}
            title={label}
            aria-label={label}
            aria-pressed={value === color}
            onClick={() => {
              if (value !== color) onPick(color);
            }}
          />
        );
      })}
    </div>
  );
};

RoadColorButtons.propTypes = {
  value: PropTypes.string,
  onPick: PropTypes.func.isRequired
};
