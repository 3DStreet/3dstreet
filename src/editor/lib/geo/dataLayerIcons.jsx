import {
  BikeLanesIcon,
  BlockedBikeLanesIcon,
  HistoricTerrainIcon,
  LayersIcon,
  LivingCityIcon,
  PointCloudIcon,
  StreetPhotosIcon
} from '@shared/icons';
import { getDataSource } from '../../../tested/geo-data-sources.js';
import { isUnloadedSurvey } from '../../../usgs-lidar-sources.js';

/** Icons a data source can name in its descriptor's `icon`. */
export const DATA_LAYER_ICONS = {
  'bike-lanes': BikeLanesIcon,
  'blocked-bike-lanes': BlockedBikeLanesIcon,
  'historic-terrain': HistoricTerrainIcon,
  'living-city': LivingCityIcon,
  'point-cloud': PointCloudIcon,
  'street-photos': StreetPhotosIcon
};

/** The icon of a data source; a plain layer icon when the source is gone. */
export function dataSourceIcon(sourceId) {
  const icon = isUnloadedSurvey(sourceId)
    ? 'point-cloud'
    : getDataSource(sourceId)?.icon;
  const Icon = DATA_LAYER_ICONS[icon] ?? LayersIcon;
  return <Icon />;
}
