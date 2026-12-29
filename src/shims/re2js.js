/**
 * Stand-in for `re2js`, aliased in rspack.config.js and rspack.prod.config.js.
 *
 * Firestore imports this 150 KiB regex engine only to evaluate the regex and
 * `like` operators of its Pipelines API on the client. We use plain queries,
 * which never reach it. If you start using pipelines, remove the alias.
 */
const unavailable = () => {
  throw new Error(
    're2js is left out of the bundle: remove its alias in the rspack configs to use Firestore pipeline regexes.'
  );
};

export const RE2JS = { compile: unavailable };
