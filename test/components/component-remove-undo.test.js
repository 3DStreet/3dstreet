import { beforeAll, expect, it } from 'vitest';
import { elFactory } from './helpers.js';

let ComponentRemoveCommand;
beforeAll(async () => {
  window.AFRAME_ASYNC = true;
  await import('aframe');
  window.STREET = window.STREET || {};
  await import('../../src/aframe-components/transform-lock.js');
  await import('../../src/aframe-components/base-anchor.js');
  ({ ComponentRemoveCommand } =
    await import('../../src/editor/lib/commands/ComponentRemoveCommand.js'));
  window.AFRAME.emitReady();
});

it.each(['base-anchor', 'transform-lock'])(
  'undo adds back %s, which has no properties',
  async (component) => {
    const entity = await elFactory();
    entity.setAttribute('geometry', 'primitive: box');
    entity.setAttribute(component, '');
    const command = new ComponentRemoveCommand({}, { entity, component });
    command.execute();
    expect(!!entity.components[component]).toBe(false);
    command.undo();
    expect(!!entity.components[component]).toBe(true);
  }
);
