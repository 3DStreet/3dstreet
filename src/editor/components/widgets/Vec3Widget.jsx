import NumberWidget from './NumberWidget';
import PropTypes from 'prop-types';
import React from 'react';
import { AwesomeIcon } from '../elements/AwesomeIcon';
import { faLink, faLinkSlash } from '@fortawesome/free-solid-svg-icons';
import { areVectorsEqual } from '../../lib/utils.js';
import {
  isUniformScale,
  linkedScaleUpdate,
  isScaleLinked,
  setScaleLinked
} from '../../lib/linkedScale.js';

export default class Vec3Widget extends React.Component {
  static propTypes = {
    onChange: PropTypes.func,
    value: PropTypes.object.isRequired,
    // Show a link toggle; while linked (and the axes are already equal),
    // editing one axis writes the same value to all three (scale rows). Off
    // by default so position/rotation and other vec3 props keep independent
    // axes.
    linkable: PropTypes.bool,
    // What the link belongs to (the entity whose scale this is): each entity
    // opens linked unless it was unlinked itself this session (#2188).
    linkKey: PropTypes.object,
    linkTitle: PropTypes.string,
    unlinkTitle: PropTypes.string,
    // Tooltip while the link is unavailable because the axes differ.
    linkUnavailableTitle: PropTypes.string
  };

  constructor(props) {
    super(props);
    this.state = {
      x: props.value.x,
      y: props.value.y,
      z: props.value.z,
      linked: props.linkable ? isScaleLinked(props.linkKey) : false
    };
  }

  // Linking only applies to a uniform scale; a non-uniform one (e.g. after
  // unlinked edits) keeps independent axes until reset makes it uniform.
  isLinkActive() {
    return (
      this.props.linkable && this.state.linked && isUniformScale(this.state)
    );
  }

  onChange = (name, value) => {
    const rounded = parseFloat(value.toFixed(5));
    const next = this.isLinkActive()
      ? linkedScaleUpdate(rounded)
      : { [name]: rounded };
    this.setState(next, () => {
      if (this.props.onChange) {
        const { x, y, z } = this.state;
        this.props.onChange(name, { x, y, z });
      }
    });
  };

  toggleLinked = () => {
    const linked = !this.state.linked;
    setScaleLinked(this.props.linkKey, linked);
    this.setState({ linked });
  };

  componentDidUpdate(prevProps) {
    const props = this.props;
    // The row can stay mounted while the selection moves to another entity:
    // take that entity's own link state rather than carrying this one's over.
    if (
      props.linkKey !== prevProps.linkKey ||
      props.linkable !== prevProps.linkable
    ) {
      this.setState({
        linked: props.linkable ? isScaleLinked(props.linkKey) : false
      });
    }
    if (!areVectorsEqual(props.value, this.state)) {
      this.setState({
        x: props.value.x,
        y: props.value.y,
        z: props.value.z
      });
    }
  }

  render() {
    const { linkable, linkTitle, unlinkTitle, linkUnavailableTitle } =
      this.props;
    const { linked } = this.state;
    const uniform = isUniformScale(this.state);
    return (
      <div className="vec3">
        <NumberWidget name="x" value={this.state.x} onChange={this.onChange} />
        <NumberWidget name="y" value={this.state.y} onChange={this.onChange} />
        <NumberWidget name="z" value={this.state.z} onChange={this.onChange} />
        {linkable && (
          <button
            type="button"
            className={`vec3-tool vec3-link${
              linked && uniform ? ' vec3-link--on' : ''
            }`}
            onClick={this.toggleLinked}
            disabled={!uniform}
            title={
              !uniform ? linkUnavailableTitle : linked ? unlinkTitle : linkTitle
            }
            aria-pressed={linked && uniform}
            data-testid="vec3-link"
          >
            <AwesomeIcon icon={linked ? faLink : faLinkSlash} size={13} />
          </button>
        )}
      </div>
    );
  }
}
