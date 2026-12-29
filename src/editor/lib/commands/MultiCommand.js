import { Command } from '../command.js';
import { commandsByType } from './index.js';

/**
 * @param editor Editor
 * @param commands
 *                 `[type, payload, callback]` tuples. When every payload carries
 *                 the same `mergeKey`, repeats of the batch merge into one undo
 *                 step, as a dragged single property does (all `entityupdate`).
 * @param callback Optional callback to call after all commands are executed,
 *                 get as argument the created entity or null if last command is entityremove.
 * @constructor
 */
export class MultiCommand extends Command {
  constructor(editor, commands, callback = undefined) {
    super(editor);

    this.type = 'multi';
    this.name = 'Multiple changes';
    this.updatable = false;
    this.callback = callback;
    this.commands = commands
      .map((cmdTuple) => {
        const Cmd = commandsByType.get(cmdTuple[0]);
        if (!Cmd) {
          console.error(`Command ${cmdTuple[0]} not found`);
          return null;
        }
        return new Cmd(editor, cmdTuple[1], cmdTuple[2]);
      })
      .filter(Boolean);

    const mergeKey = commands[0]?.[1]?.mergeKey;
    if (
      mergeKey &&
      this.commands.every((command) => command.type === 'entityupdate') &&
      commands.every((cmdTuple) => cmdTuple[1]?.mergeKey === mergeKey)
    ) {
      // What History compares to decide that two commands can merge.
      this.updatable = true;
      this.entityId = this.commands.map((c) => c.entityId).join(' ');
      this.component = this.commands.map((c) => c.component).join(' ');
      this.property = mergeKey;
    }
  }

  update(multi) {
    this.commands.forEach((command, i) => command.update(multi.commands[i]));
  }

  execute() {
    const run = this.commands
      .toReversed()
      .reduce((nextCommandCallback, command) => {
        return (entityIgnored) => {
          return command.execute(nextCommandCallback);
        };
      }, this.callback); // latest callback uses the entity as parameter
    return run();
  }

  undo() {
    const run = this.commands.reduce((nextCommandCallback, command) => {
      return (entityIgnored) => {
        return command.undo(nextCommandCallback);
      };
    }, this.callback); // latest callback uses the entity as parameter
    return run();
  }
}
