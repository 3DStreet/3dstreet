import Collapsible from '../Collapsible';
import Events from '../../lib/Events';
import PropTypes from 'prop-types';
import PropertyRow from './PropertyRow';
import React from 'react';
import { shouldShowProperty } from '../../lib/utils';
import { TrashIcon } from '@shared/icons';
import { dialog } from '@shared/dialog';
import { formatSharedMessage } from '@shared/i18n/sharedMessages';

const isSingleProperty = AFRAME.schema.isSingleProperty;

// Friendly labels for the multi-instance street-generated components so the
// panel header reads e.g. "Clones 2" instead of "street-generated-clones__2".
const GENERATED_COMPONENT_LABELS = {
  'focus-hotspot': 'Focus Hotspot',
  'viewer-start': 'Starting View',
  'build-area': 'Build Area',
  'geo-flatten': 'Flatten Terrain',
  'street-generated-clones': 'Clones',
  'street-generated-striping': 'Striping',
  'street-generated-stencil': 'Stencils',
  'street-generated-pedestrians': 'Pedestrians',
  'street-generated-rail': 'Rail'
};

function getFriendlyComponentName(componentName) {
  const [base, modifier] = componentName.split('__');
  const label = GENERATED_COMPONENT_LABELS[base];
  if (!label) return componentName;
  // Single-instance role components carry no index.
  if (!base.startsWith('street-generated-')) return label;
  // Bare instance is index 1; the __n modifier maps directly to the label number.
  return `${label} ${modifier || '1'}`;
}

/**
 * Single component.
 */
export default class Component extends React.Component {
  static propTypes = {
    component: PropTypes.any,
    entity: PropTypes.object,
    isCollapsed: PropTypes.bool,
    name: PropTypes.string,
    // Property names to omit from the rendered rows (e.g. advanced geometry
    // props promoted into the featured section but too low-level to surface
    // there — they remain available under Advanced Components).
    hideProperties: PropTypes.array,
    // Optional per-property render overrides, keyed by property name. A match
    // replaces that property's generic widget row with a purpose-built control
    // while leaving its position in the schema order — and every other property
    // — untouched, so a schema that grows later still surfaces the new props.
    // Receives ({ name, schema, value, componentname, entity }).
    propertyRenderers: PropTypes.object,
    // Optional curated rows rendered inside the section, above the
    // schema-driven property rows (e.g. the shape section's direction and
    // curve-style controls).
    children: PropTypes.node,
    // Optional header title replacing the friendly component name (e.g. the
    // shape component's section reads "Style").
    title: PropTypes.string,
    // Optional icon rendered in the header before the title, so a role
    // component's bar matches its scene-graph badge.
    icon: PropTypes.node,
    // Optional replacement for the generic "may corrupt your scene" removal
    // prompt, for components whose removal is a routine authoring action.
    removeConfirmMessage: PropTypes.string
  };

  constructor(props) {
    super(props);
    this.state = {
      entity: this.props.entity,
      name: this.props.name
    };
  }

  onEntityUpdate = (detail) => {
    if (detail.entity !== this.props.entity) {
      return;
    }
    if (detail.component === this.props.name) {
      this.forceUpdate();
    }
  };

  componentDidMount() {
    Events.on('entityupdate', this.onEntityUpdate);
  }

  componentWillUnmount() {
    Events.off('entityupdate', this.onEntityUpdate);
  }

  static getDerivedStateFromProps(props, state) {
    if (state.entity !== props.entity) {
      return { entity: props.entity };
    }
    if (state.name !== props.name) {
      return { name: props.name };
    }
    return null;
  }

  removeComponent = async (event) => {
    var componentName = this.props.name;
    event.stopPropagation();
    const ok = await dialog.confirm({
      title: formatSharedMessage('removeComponentTitle', {
        name: componentName
      }),
      message:
        this.props.removeConfirmMessage ||
        formatSharedMessage('removeComponentWarning'),
      confirmLabel: formatSharedMessage('dialogRemove'),
      danger: true
    });
    if (ok) {
      AFRAME.INSPECTOR.execute('componentremove', {
        entity: this.props.entity,
        component: componentName
      });
    }
  };

  /**
   * Render propert(ies) of the component.
   */
  renderPropertyRows = () => {
    const componentData = this.props.component;

    if (isSingleProperty(componentData.schema)) {
      const componentName = this.props.name;
      const schema = AFRAME.components[componentName.split('__')[0]].schema;
      return (
        <PropertyRow
          key={componentName}
          name={componentName}
          schema={schema}
          data={componentData.data}
          componentname={componentName}
          isSingle={true}
          entity={this.props.entity}
        />
      );
    }

    const hideProperties = this.props.hideProperties || [];
    const propertyRenderers = this.props.propertyRenderers || {};
    return (
      Object.keys(componentData.schema)
        // `primitive` is the discriminator that decides which other fields apply
        // (e.g. box -> width/depth/height), so surface it first; rest alphabetical.
        .sort((a, b) => {
          if (a === 'primitive') return -1;
          if (b === 'primitive') return 1;
          return a < b ? -1 : a > b ? 1 : 0;
        })
        .filter((propertyName) => {
          return (
            !hideProperties.includes(propertyName) &&
            shouldShowProperty(propertyName, componentData)
          );
        })
        .map((propertyName) => (
          <div className="detailed" key={propertyName}>
            {propertyRenderers[propertyName] ? (
              propertyRenderers[propertyName]({
                name: propertyName,
                schema: componentData.schema[propertyName],
                value: componentData.data[propertyName],
                componentname: this.props.name,
                entity: this.props.entity
              })
            ) : (
              <PropertyRow
                name={propertyName}
                schema={componentData.schema[propertyName]}
                data={componentData.data[propertyName]}
                componentname={this.props.name}
                isSingle={false}
                entity={this.props.entity}
              />
            )}
          </div>
        ))
    );
  };

  render() {
    const componentName = this.props.name;

    return (
      <Collapsible
        collapsed={this.props.isCollapsed}
        // Collapse preference is remembered per component name across
        // entities (#1981); instances (`__2`…) share their base name's pref.
        sectionKey={componentName.split('__')[0]}
      >
        <div className="componentHeader collapsible-header">
          <span className="componentTitle" title={componentName}>
            {this.props.icon && (
              <span className="componentIcon">{this.props.icon}</span>
            )}
            <span>
              {this.props.title || getFriendlyComponentName(componentName)}
            </span>
          </span>
          <div className="componentHeaderActions">
            <a
              title="Remove component"
              className="button remove-button"
              onClick={this.removeComponent}
            >
              <TrashIcon />
            </a>
          </div>
        </div>
        <div className="collapsible-content">
          {this.props.children}
          {this.renderPropertyRows()}
        </div>
      </Collapsible>
    );
  }
}
