import NumberWidget from './NumberWidget';
import PropTypes from 'prop-types';
import React from 'react';
import { AwesomeIcon } from '../elements/AwesomeIcon';
import { faLink, faLinkSlash } from '@fortawesome/free-solid-svg-icons';
import { areVectorsEqual } from '../../lib/utils.js';
import { isUniformScale, linkedScaleUpdate } from '../../lib/linkedScale.js';

export default class Vec3Widget extends React.Component {
  static propTypes = {
    onChange: PropTypes.func,
    value: PropTypes.object.isRequired,
    // Show a link toggle; a uniform value is linked (editing one axis writes
    // the same value to all three) unless the toggle unlinked it (scale rows).
    // Off by default so position/rotation and other vec3 props keep
    // independent axes.
    linkable: PropTypes.bool,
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
      // The toggle's one-shot override: unlink a uniform scale so the next
      // edit changes one axis. Cleared once the axes differ or the value
      // changes from outside, so a uniform scale is linked again by default.
      unlinked: false
    };
  }

  // Linked whenever the axes are equal (see linkedScale.js), unless unlinked.
  isLinkActive() {
    return (
      this.props.linkable && !this.state.unlinked && isUniformScale(this.state)
    );
  }

  onChange = (name, value) => {
    const rounded = parseFloat(value.toFixed(5));
    const next = this.isLinkActive()
      ? linkedScaleUpdate(rounded)
      : { [name]: rounded };
    // Once the axes differ the unlink override is spent: making them equal
    // again relinks.
    if (!isUniformScale({ ...this.state, ...next })) next.unlinked = false;
    this.setState(next, () => {
      if (this.props.onChange) {
        const { x, y, z } = this.state;
        this.props.onChange(name, { x, y, z });
      }
    });
  };

  toggleLinked = () => {
    this.setState((state) => ({ unlinked: !state.unlinked }));
  };

  componentDidUpdate() {
    const props = this.props;
    if (!areVectorsEqual(props.value, this.state)) {
      // A change from outside (another entity selected, undo, gizmo) starts
      // from the default again: linked if uniform.
      this.setState({
        x: props.value.x,
        y: props.value.y,
        z: props.value.z,
        unlinked: false
      });
    }
  }

  render() {
    const { linkable, linkTitle, unlinkTitle, linkUnavailableTitle } =
      this.props;
    const uniform = isUniformScale(this.state);
    const linked = uniform && !this.state.unlinked;
    return (
      <div className="vec3">
        <NumberWidget name="x" value={this.state.x} onChange={this.onChange} />
        <NumberWidget name="y" value={this.state.y} onChange={this.onChange} />
        <NumberWidget name="z" value={this.state.z} onChange={this.onChange} />
        {linkable && (
          <button
            type="button"
            className={`vec3-tool vec3-link${linked ? ' vec3-link--on' : ''}`}
            onClick={this.toggleLinked}
            disabled={!uniform}
            title={
              !uniform ? linkUnavailableTitle : linked ? unlinkTitle : linkTitle
            }
            aria-pressed={linked}
            data-testid="vec3-link"
          >
            <AwesomeIcon icon={linked ? faLink : faLinkSlash} size={13} />
          </button>
        )}
      </div>
    );
  }
}
