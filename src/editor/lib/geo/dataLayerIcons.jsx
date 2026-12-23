import { HistoricTerrainIcon, LayersIcon, PointCloudIcon } from '@shared/icons';
import { getDataSource } from '../../../tested/geo-data-sources.js';

/** Icons a data source can name in its descriptor's `icon`. */
export const DATA_LAYER_ICONS = {
  'historic-terrain': HistoricTerrainIcon,
  'point-cloud': PointCloudIcon
};

/** The icon of a data source; a plain layer icon when the source is gone. */
export function dataSourceIcon(sourceId) {
  const Icon = DATA_LAYER_ICONS[getDataSource(sourceId)?.icon] ?? LayersIcon;
  return <Icon />;
}
