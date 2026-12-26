/**
 * What `import posthog from 'posthog-js'` resolves to in the built apps
 * (aliased in rspack.config.js and rspack.prod.config.js).
 *
 * The library is 200 KiB and nothing on the first screen needs it, so it loads
 * as its own chunk once init() is called. Calls made before it arrives wait in
 * a queue and are replayed in order, events with the time they happened.
 *
 * Only the methods the apps use are here. All of them are fire and forget; one
 * that returns a value (get_distinct_id, feature flags) can't be queued and
 * has to wait for the library.
 */

// Without init() (development builds) nothing ever drains the queue.
const MAX_QUEUED = 500;

let client = null;
let queue = [];

function call(method, args) {
  if (client) {
    client[method](...args);
  } else if (queue && queue.length < MAX_QUEUED) {
    queue.push([method, args]);
  }
}

const posthog = {
  init(token, options) {
    return import('posthog-js/dist/module.js').then(
      ({ default: loaded }) => {
        loaded.init(token, options);
        client = loaded;
        const waiting = queue ?? [];
        queue = null;
        waiting.forEach(([method, args]) => client[method](...args));
      },
      (error) => {
        queue = null;
        console.warn('Analytics did not load:', error);
      }
    );
  },
  capture(event, properties, options) {
    call('capture', [
      event,
      properties,
      client ? options : { timestamp: new Date(), ...options }
    ]);
  },
  identify: (...args) => call('identify', args),
  register: (...args) => call('register', args),
  reset: (...args) => call('reset', args)
};

export default posthog;
