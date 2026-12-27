import PropTypes from 'prop-types';
import NumberWidget from '../widgets/NumberWidget';
import useStore from '@/store.js';
import { parseLength, toDisplay, toMetres } from '../../lib/lengthUnits.js';

// A PropertyRow for a length stored in metres that displays and edits in the
// user's units preference (the Metric/Imperial toggle). The component value
// stays metres on disk and in every command; only the widget converts.
// Two decimals in both units, matching shapeMeasure.formatLength.

// Re-exported for other length-editing controls (segment panel width/slope
// fields) so every metre-backed field converts identically.
export { toDisplay, toMetres };

const LengthPropertyRow = ({
  entity,
  componentname,
  name,
  label,
  schema,
  data,
  scale = 1,
  onValueChange
}) => {
  const units = useStore((s) => s.unitsPreference) || 'metric';
  const id = `${componentname}:${name}`;
  const value = typeof data === 'number' ? data : 0;

  const onChange = (_name, displayValue) => {
    // Round after converting so a typed "10 ft" doesn't store 3.0480001.
    const metres = parseFloat(
      (toMetres(displayValue, units) / scale).toFixed(scale === 1 ? 4 : 6)
    );
    onValueChange?.(name, metres);
    AFRAME.INSPECTOR.execute('entityupdate', {
      entity,
      component: componentname,
      property: name,
      value: metres
    });
  };

  const title = `${name}\n - type: ${schema.type}\n - value: ${value} m`;

  return (
    <div className="propertyRow">
      <label
        htmlFor={id}
        className="text"
        title={title}
        style={label ? { textTransform: 'none' } : null}
      >
        {label || name}
      </label>
      <NumberWidget
        id={id}
        name={name}
        value={toDisplay(value * scale, units)}
        min={
          schema.min !== undefined
            ? toDisplay(schema.min * scale, units)
            : -Infinity
        }
        max={
          schema.max !== undefined
            ? toDisplay(schema.max * scale, units)
            : Infinity
        }
        precision={2}
        unit={units === 'imperial' ? 'ft' : 'm'}
        parse={(text) => parseLength(text, units)}
        onChange={onChange}
      />
    </div>
  );
};

LengthPropertyRow.propTypes = {
  entity: PropTypes.object.isRequired,
  componentname: PropTypes.string.isRequired,
  name: PropTypes.string.isRequired,
  label: PropTypes.string,
  schema: PropTypes.object.isRequired,
  data: PropTypes.number,
  // The entity's scale along this length: the row then shows and edits the
  // real size while the property keeps its unscaled value.
  scale: PropTypes.number,
  onValueChange: PropTypes.func
};

export default LengthPropertyRow;
