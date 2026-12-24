import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import useStore from '@/store';
import Events from '../../lib/Events';
import { activatedGeo } from '../../lib/geo/baseMaps.js';
import BaseMapLabel from '../scenegraph/BaseMapLabel';
import EntityLabel from '../scenegraph/EntityLabel';

/** The Geospatial panel's title: the base map's while its row is selected. */
const GeoPanelTitle = ({ entity }) => {
  const baseMapSelected = useStore((state) => state.baseMapSelected);
  const [, forceUpdate] = useState({});

  useEffect(() => {
    const onUpdate = (detail) => {
      if (detail.component === 'street-geo') forceUpdate({});
    };
    Events.on('entityupdate', onUpdate);
    return () => Events.off('entityupdate', onUpdate);
  }, []);

  const geo = baseMapSelected && activatedGeo(entity);
  return geo ? <BaseMapLabel geo={geo} /> : <EntityLabel entity={entity} />;
};

GeoPanelTitle.propTypes = { entity: PropTypes.object.isRequired };

export default GeoPanelTitle;
