/**
 * Every AI model a team can allow or turn off (#2370), grouped by use, for
 * the team's settings. The ids are what `orgs/{orgId}.allowedAiModels` holds
 * and the server checks; test/generator/ai-models-sync.test.js guards drift
 * from the pickers and the server's tables.
 */
import { REPLICATE_MODELS, VIDEO_MODELS } from './replicateModels.js';

/** The Console's model: CONSOLE_MODEL in public/functions/ai-model-policy.js. */
export const CONSOLE_MODEL_ID = 'gemini-flash';

const entriesOf = (models) =>
  Object.entries(models).map(([id, { name, maker }]) => ({ id, name, maker }));

export const AI_MODEL_USES = [
  {
    use: 'console',
    models: [{ id: CONSOLE_MODEL_ID, name: 'Gemini Flash', maker: 'Google' }]
  },
  { use: 'image', models: entriesOf(REPLICATE_MODELS) },
  { use: 'video', models: entriesOf(VIDEO_MODELS) },
  {
    use: 'mesh',
    models: [
      { id: 'trellis', name: 'TRELLIS 2', maker: 'Microsoft' },
      { id: 'hunyuan-3d', name: 'Hunyuan3D', maker: 'Tencent' },
      { id: 'meshy', name: 'Meshy', maker: 'Meshy' }
    ]
  },
  {
    use: 'splat',
    models: [
      { id: 'sharp-ml', name: 'SHARP', maker: 'Apple' },
      // All its quality tiers.
      { id: 'vid2scene', name: 'vid2scene', maker: 'samuelm2' }
    ]
  }
];

export const ALL_AI_MODEL_IDS = AI_MODEL_USES.flatMap(({ models }) =>
  models.map(({ id }) => id)
);
