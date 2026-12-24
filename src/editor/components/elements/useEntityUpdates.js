import { useEffect, useReducer } from 'react';
import Events from '../../lib/Events';

/**
 * Re-render when one of `components` changes on `entity`, through a command,
 * undo, or a component being added or removed.
 */
export default function useEntityUpdates(entity, components) {
  const [, refresh] = useReducer((n) => n + 1, 0);
  const names = components.join(' ');
  useEffect(() => {
    const onUpdate = (detail) => {
      if (
        detail.entity === entity &&
        names.split(' ').includes(detail.component)
      ) {
        refresh();
      }
    };
    const events = ['entityupdate', 'componentadd', 'componentremove'];
    events.forEach((name) => Events.on(name, onUpdate));
    return () => events.forEach((name) => Events.off(name, onUpdate));
  }, [entity, names]);
}
