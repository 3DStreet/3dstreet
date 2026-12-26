/**
 * Fetches the index of USGS lidar surveys and registers each as a data source
 * (src/tested/usgs-lidar.js). The index is a chunk of its own: it is downloaded
 * when the Data Layers list opens or a scene has one of these surveys.
 */
import {
  allDataSources,
  getDataSource,
  registerDataSources
} from './tested/geo-data-sources.js';
import {
  surveySource,
  surveyYear,
  USGS_LIDAR_PREFIX
} from './tested/usgs-lidar.js';

let loading = null;

export function loadUsgsLidarSources() {
  loading ??= import('./usgs-lidar-index.json').then(
    ({ default: surveys }) => {
      // San Francisco 2023 has an entry of its own. What the surveys have in
      // common, they share with it.
      const sf = getDataSource('usgs-lidar-sf-2023');
      const shared = {
        ...sf,
        baseUrl: sf.baseUrl.slice(0, -`${sf.version}/`.length),
        era: undefined
      };
      const known = new Set(allDataSources().map((s) => s.version));
      registerDataSources(
        surveys
          .filter(({ name }) => !known.has(name))
          // Newest first: the order they are listed in.
          .sort((a, b) => surveyYear(b.name) - surveyYear(a.name))
          .map((survey) => surveySource(survey, shared))
      );
    },
    (error) => {
      // Let the next request try again.
      loading = null;
      throw error;
    }
  );
  return loading;
}

/** Might `id` be a survey whose index is not loaded yet? */
export function isUnloadedSurvey(id) {
  return !!id?.startsWith(USGS_LIDAR_PREFIX) && !getDataSource(id);
}
