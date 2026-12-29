import { useEffect, useState } from 'react';
import { loadUsgsLidarSources } from '../../../usgs-lidar-sources.js';

/**
 * Loads the USGS lidar surveys while `needed`, and renders again when they are
 * there. @returns {'loading' | 'ready' | 'failed'}
 */
export function useLidarSurveys(needed = true) {
  const [status, setStatus] = useState('loading');
  useEffect(() => {
    if (!needed) return undefined;
    let isCurrent = true;
    loadUsgsLidarSources().then(
      () => isCurrent && setStatus('ready'),
      (error) => {
        console.warn('Could not load the lidar surveys:', error);
        if (isCurrent) setStatus('failed');
      }
    );
    return () => {
      isCurrent = false;
    };
  }, [needed]);
  return status;
}
