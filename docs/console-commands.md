# The Console by hand

Commands anyone can type in the Console, with autocomplete and without AI
([#2186](https://github.com/3DStreet/3dstreet/issues/2186)): "add 60 ft
street", "add 5 trees on sidewalk", "sky night". It works signed out and with
the assistant off.

## What goes where

- A line that starts with `/` is always a command.
- Signed out, or after `/assistant off`, everything typed is a command and the
  slash is optional. Nothing is sent to an AI.
- With the assistant on, other text goes to it ([console-agent.md](console-agent.md)).

`/assistant on|off` is kept per device (`src/editor/lib/agent/assistantSwitch.js`).
A team setting that turns the assistant off belongs there too.

## The three layers

1. **The command language** (`src/editor/lib/consoleCommands/language.js`,
   `words.js`): pure, tested without an editor. `parse` turns a line into an
   action with a `preview`; `suggest` says what can come next. It knows
   synonyms, plurals and one-letter typos. `sceneContext.js` tells it what the
   library, the scene and each object's settings hold right now.
2. **The intent model** (`intentModel.js`, `intents.js`): for a sentence the
   language can't read. "make it feel greener" offers `add 5 Tree on Sidewalk`.
   It runs in the browser.
3. **The actions** (`actions.js`): everything goes through the editor's own
   commands, so each line can be undone and obeys the transform guard.

Rules to keep:

- The model's guesses are **offered, never run**. So are the candidates when a
  name fits several objects, except for where to _place_ something, which takes
  the best match and names it in the preview.
- A place in the world is not typed: `/location` opens the location window
  (signed out, the sign-in that leads to it), where geospatial is explained and
  paid for. Do not add a city list or coordinates here.
- Bare numbers are in the user's units.

## Adding a command

Add it to `COMMANDS` in `language.js` (with examples: a test parses every one,
and every half-typed start of it), carry out its action type in `runAction`,
and if people ask for it in other words, add a goal to the model.

## Loading

Nothing is added to the editor's first download. `console-commands` loads when
the Console's input is first focused; `console-intent-model` (about 300 KB
compressed) the first time a line isn't understood. The two stay under 500 KB.

## The intent model

One softmax over about 45 goals ("seating", "night", "delete"). Its inputs are
the average of the words' vectors, which lets it understand words it was never
taught, and the taught words themselves. Misspelled words are first matched to
its vocabulary of about 7,900.

- `scripts/console-intent/phrases.mjs`: what it learns from, by goal.
- `scripts/console-intent/heldout.mjs`: requests it is only scored on. Never
  copy these into the phrases.
- `scripts/console-intent/train.mjs`: trains it and writes `intentModel.json`.
  The header says how to run it (about 15 seconds).
- `LINES` and `ABOUT_OBJECT` in `intents.js`: the commands each goal offers.

On the 129 held-out requests the right goal is first 68% of the time and in the
first three 86%. Those requests were written by the same author as the phrases,
so expect less from real users. It is English only.

The word vectors are [GloVe](https://nlp.stanford.edu/projects/glove/) (Public
Domain Dedication and License), from the MIT-licensed npm package
`wink-embeddings-sg-100d`, reduced to 64 numbers of four bits.

## Telemetry

`console_command` with the action type and whether it worked; never the text.
