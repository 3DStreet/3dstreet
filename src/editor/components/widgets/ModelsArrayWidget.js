import React from 'react';
import PropTypes from 'prop-types';
import Select, { components } from 'react-select';
import Events from '../../lib/Events';
import { DropdownArrowIcon } from '@shared/icons';
import { getGroupedMixinOptions } from '../../lib/mixinUtils';
import {
  isModelUrl,
  readMixinIds,
  unknownCloneModels
} from '../../../tested/clone-models.js';

// The file name of a model URL; Storage URLs encode the path's slashes.
function fileNameOf(url) {
  let path = url.split('?')[0];
  try {
    path = decodeURIComponent(path);
  } catch {
    // keep the raw path
  }
  return path.split('/').pop() || url;
}

// A chip for a value that names no model (#2238): a scene saved with an
// uploaded model's URL, or an unknown id, renders nothing for it.
function chipForValue(value, unknown) {
  if (!unknown.has(value)) return { label: value, value };
  const url = isModelUrl(value);
  const shortName = url ? fileNameOf(value) : value;
  return {
    label: `⚠ ${shortName}`,
    value,
    unresolved: true,
    title: url
      ? `Not found: uploaded models can't be repeated along a lane yet, so this renders nothing. Remove it and place copies of the model instead. (${value})`
      : `Not found: '${value}' is not a known model, so it renders nothing. Remove it or pick a model from the list.`
  };
}

const unresolvedChipStyles = {
  multiValue: (base, { data }) =>
    data.unresolved
      ? { ...base, background: '#5c2323', outline: '1px solid #f87171' }
      : base
};

const TitledMultiValueLabel = (props) => (
  <components.MultiValueLabel
    {...props}
    innerProps={{ ...props.innerProps, title: props.data.title }}
  />
);

export default class ModelsArrayWidget extends React.Component {
  static propTypes = {
    entity: PropTypes.object.isRequired,
    componentname: PropTypes.string.isRequired,
    modelsArray: PropTypes.array,
    // Collapse selected-model chips beyond this count into one "+N" chip
    // (opening the menu still lists and removes every model). Off by default.
    maxChips: PropTypes.number,
    label: PropTypes.string
  };

  constructor(props) {
    super(props);
    this.state = { modelsArrayWidget: this.getModelsArrayValueForWidget() };
  }

  onEntityUpdate = (detail) => {
    if (detail.entity !== this.props.entity) {
      return;
    }
    if (detail.component === this.props.componentname) {
      this.setState({ modelsArrayWidget: this.getModelsArrayValueForWidget() });
    }
  };

  componentDidMount() {
    Events.on('entityupdate', this.onEntityUpdate);
  }

  componentWillUnmount() {
    Events.off('entityupdate', this.onEntityUpdate);
  }

  componentDidUpdate(prevProps, prevState) {
    // Refresh when the entity changes, or when the underlying modelsArray
    // changes out from under us (e.g. a segment type change regenerates the
    // clones component with new models without firing an entityupdate event).
    const entityChanged = this.props.entity !== prevProps.entity;
    const modelsChanged =
      (prevProps.modelsArray || []).join(',') !==
      (this.props.modelsArray || []).join(',');
    if (entityChanged || modelsChanged) {
      this.setState({ modelsArrayWidget: this.getModelsArrayValueForWidget() });
    }
  }

  getModelsArrayValueForWidget() {
    const modelsArrayRaw =
      this.props.entity.getAttribute(this.props.componentname)?.modelsArray ??
      [];
    const mixinIds = readMixinIds();
    const unknown = new Set(
      mixinIds ? unknownCloneModels(modelsArrayRaw, mixinIds) : []
    );
    return modelsArrayRaw.map((v) => chipForValue(v, unknown));
  }

  updateModels = (value) => {
    const entity = this.props.entity;
    this.setState({ modelsArrayWidget: value });
    const modelsArrayForSaving = value.map((v) => v.value);
    const entityUpdateCommand = {
      entity: entity,
      component: this.props.componentname, // such as 'street-generated-clones__1'
      property: 'modelsArray',
      value: modelsArrayForSaving
    };
    AFRAME.INSPECTOR.execute('entityupdate', entityUpdateCommand);
  };

  render() {
    const groupStyles = {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between'
    };

    const formatGroupLabel = (data) => (
      <div style={groupStyles}>
        <span>{data.label}</span>
      </div>
    );

    const handleHeaderClick = (id) => {
      const node = document.querySelector(`#${id}`).parentElement
        .nextElementSibling;
      const classes = node.classList;
      if (classes.contains('collapsed')) {
        node.classList.remove('collapsed');
      } else {
        node.classList.add('collapsed');
      }
    };

    const maxChips = this.props.maxChips;
    const CollapsedMultiValue = (props) => {
      if (props.index < maxChips) {
        return <components.MultiValue {...props} />;
      }
      if (props.index === maxChips) {
        return (
          <span className="chip-overflow">
            +{props.getValue().length - maxChips}
          </span>
        );
      }
      return null;
    };

    const CustomGroupHeading = (props) => {
      return (
        <div
          className="group-heading-wrapper"
          onClick={() => handleHeaderClick(props.id)}
        >
          <components.GroupHeading className="collapsed" {...props} />
        </div>
      );
    };

    return (
      <div className="mixinOptions">
        <div className="propertyRow">
          <span className="text">{this.props.label || 'Models'}</span>
          <span className="mixinValue">
            <Select
              id="mixinSelect"
              classNamePrefix="select-single"
              options={getGroupedMixinOptions(false)}
              components={{
                GroupHeading: CustomGroupHeading,
                DropdownIndicator: DropdownArrowIcon,
                IndicatorSeparator: () => null,
                MultiValueLabel: TitledMultiValueLabel,
                ...(maxChips ? { MultiValue: CollapsedMultiValue } : {})
              }}
              formatGroupLabel={formatGroupLabel}
              styles={unresolvedChipStyles}
              isMulti={true}
              isSearchable={true}
              isClearable={false}
              placeholder="Search models..."
              noResultsText="No models found"
              onChange={this.updateModels.bind(this)}
              simpleValue
              value={this.state.modelsArrayWidget}
              menuPosition="fixed"
              menuPlacement="auto"
              minMenuHeight={300}
            />
          </span>
        </div>
      </div>
    );
  }
}
