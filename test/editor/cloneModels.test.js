import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/editor/lib/entity.jsx', () => ({
  createUniqueId: () => 'x',
  updateEntity: () => {}
}));

import {
  isModelUrl,
  modelsArrayFromWrite,
  parseModelNames,
  readMixinIds,
  unknownCloneModels
} from '../../src/tested/clone-models.js';
import { checkCloneModelsWrite } from '../../src/editor/lib/commands/cloneModelsCheck.js';
import { EntityUpdateCommand } from '../../src/editor/lib/commands/EntityUpdateCommand.js';
import { ComponentAddCommand } from '../../src/editor/lib/commands/ComponentAddCommand.js';
import {
  readSegmentEnums,
  validateSegment
} from '../../src/editor/lib/commands/managedStreetValidation.js';

// #2238: a clones modelsArray entry that names no mixin (an uploaded model's
// URL, an unknown id) renders nothing while the tool reports success.

const UPLOAD_URL =
  'https://firebasestorage.googleapis.com/v0/b/x/o/users%2Fu1%2Fassets%2Fmy-kiosk.glb?alt=media';

describe('clone-models helpers', () => {
  it('parses arrays and comma-separated strings', () => {
    expect(parseModelNames('sedan-rig, tree3 ,')).toEqual([
      'sedan-rig',
      'tree3'
    ]);
    expect(parseModelNames([' a ', 'b'])).toEqual(['a', 'b']);
    expect(parseModelNames(undefined)).toEqual([]);
  });

  it('tells model file references from mixin ids', () => {
    expect(isModelUrl(UPLOAD_URL)).toBe(true);
    expect(isModelUrl('blob:https://x/1')).toBe(true);
    expect(isModelUrl('/assets/a.glb')).toBe(true);
    expect(isModelUrl('sedan-rig')).toBe(false);
    expect(isModelUrl('SM3D_Bld_Mixed_4fl')).toBe(false);
  });

  it('finds the entries that name no mixin', () => {
    const ids = new Set(['sedan-rig', 'tree3']);
    expect(unknownCloneModels('sedan-rig, tree3', ids)).toEqual([]);
    expect(unknownCloneModels(['sedan-rig', 'bus-x', UPLOAD_URL], ids)).toEqual(
      ['bus-x', UPLOAD_URL]
    );
  });

  it('reads modelsArray from property and whole-component writes', () => {
    expect(modelsArrayFromWrite({ property: 'modelsArray', value: 'a' })).toBe(
      'a'
    );
    expect(
      modelsArrayFromWrite({ property: 'spacing', value: '5' })
    ).toBeUndefined();
    expect(modelsArrayFromWrite({ value: { modelsArray: ['a'] } })).toEqual([
      'a'
    ]);
    expect(
      modelsArrayFromWrite({ value: `mode: fixed; modelsArray: ${UPLOAD_URL}` })
    ).toBe(UPLOAD_URL);
    expect(modelsArrayFromWrite({ value: 'mode: fixed' })).toBeUndefined();
    expect(modelsArrayFromWrite({ value: '' })).toBeUndefined();
  });
});

describe('clone model checks on the AI write paths', () => {
  let el;
  let mixins;

  beforeEach(() => {
    globalThis.AFRAME = {
      components: {
        'street-generated-clones': {
          schema: { modelsArray: { type: 'array' }, mode: {}, spacing: {} }
        },
        'street-segment': { schema: { type: { oneOf: ['drive-lane'] } } },
        'street-generated-stencil': {
          schema: { modelsArray: { oneOf: ['sharrow'] } }
        }
      }
    };
    mixins = ['sedan-rig', 'tree3'].map((id) => {
      const m = document.createElement('a-mixin');
      m.id = id;
      document.body.appendChild(m);
      return m;
    });
    el = document.createElement('div');
    el.id = 'seg-1';
    document.body.appendChild(el);
  });

  afterEach(() => {
    el.remove();
    mixins.forEach((m) => m.remove());
    delete globalThis.AFRAME;
  });

  it('reads the live mixin ids', () => {
    expect(readMixinIds()).toEqual(new Set(['sedan-rig', 'tree3']));
    mixins.forEach((m) => m.remove());
    expect(readMixinIds()).toBeNull();
  });

  it('skips the check before any mixin exists', () => {
    expect(() =>
      checkCloneModelsWrite(
        'street-generated-clones',
        { property: 'modelsArray', value: 'nope' },
        null
      )
    ).not.toThrow();
  });

  it('ignores other components', () => {
    expect(() =>
      checkCloneModelsWrite('street-generated-stencil', {
        property: 'modelsArray',
        value: 'nope'
      })
    ).not.toThrow();
  });

  describe('entityUpdate', () => {
    const transform = (overrides) =>
      EntityUpdateCommand.transformLLMArgs(
        {
          entityId: 'seg-1',
          component: 'street-generated-clones__1',
          ...overrides
        },
        { entity: el }
      );

    it('accepts known model ids', () => {
      expect(() =>
        transform({ property: 'modelsArray', value: 'sedan-rig, tree3' })
      ).not.toThrow();
    });

    it('rejects an unknown id, naming it', () => {
      expect(() =>
        transform({ property: 'modelsArray', value: 'sedan-rig, bus-x' })
      ).toThrow(
        /street-generated-clones__1\.modelsArray: unknown model\(s\) 'bus-x'.*listMixins/
      );
    });

    it('rejects an uploaded model URL and suggests entityClone', () => {
      expect(() =>
        transform({ property: 'modelsArray', value: UPLOAD_URL })
      ).toThrow(/cannot be repeated along a lane yet.*entityClone/);
    });

    it('checks whole-component writes', () => {
      expect(() =>
        transform({ value: `mode: fixed; modelsArray: ${UPLOAD_URL}` })
      ).toThrow(/entityClone/);
      expect(() =>
        transform({ value: 'mode: fixed; modelsArray: tree3' })
      ).not.toThrow();
    });

    it('passes a string modelsArray on as an array (array stringify)', () => {
      expect(
        transform({ property: 'modelsArray', value: 'sedan-rig, tree3' }).value
      ).toEqual(['sedan-rig', 'tree3']);
    });

    it('leaves other properties alone', () => {
      expect(() =>
        transform({ property: 'spacing', value: '5' })
      ).not.toThrow();
    });
  });

  describe('componentAdd', () => {
    const transform = (value) =>
      ComponentAddCommand.transformLLMArgs(
        { entityId: 'seg-1', component: 'street-generated-clones__2', value },
        { entity: el }
      );

    it('accepts known model ids', () => {
      expect(() => transform('mode: fixed; modelsArray: tree3')).not.toThrow();
      expect(() => transform(undefined)).not.toThrow();
    });

    it('rejects an unknown id', () => {
      expect(() => transform('modelsArray: bus-x')).toThrow(/'bus-x'/);
    });

    it('rejects an uploaded model URL', () => {
      expect(() => transform(`modelsArray: ${UPLOAD_URL}`)).toThrow(
        /entityClone/
      );
    });
  });

  describe('managedStreetCreate / managedStreetUpdate validation', () => {
    const segment = (modelsArray) => ({
      type: 'drive-lane',
      generated: { clones: [{ mode: 'fixed', modelsArray }] }
    });

    it('reads the live mixins into the enums by default', () => {
      expect(readSegmentEnums().mixins).toEqual(
        new Set(['sedan-rig', 'tree3'])
      );
    });

    it('accepts known model ids', () => {
      expect(validateSegment(segment('tree3'), 0, readSegmentEnums())).toEqual(
        []
      );
    });

    it('rejects an unknown id', () => {
      expect(() =>
        validateSegment(segment('bus-x'), 0, readSegmentEnums())
      ).toThrow(
        /segments\[0\]\.generated\.clones\[0\]\.modelsArray: unknown model\(s\) 'bus-x'/
      );
    });

    it('rejects an uploaded model URL', () => {
      expect(() =>
        validateSegment(segment(UPLOAD_URL), 0, readSegmentEnums())
      ).toThrow(/entityClone/);
    });
  });
});
