import { commands } from './commands/index.js';
import { open } from './marina.js';
import { Refused } from './refused.js';

const [name, ...words] = process.argv.slice(2);
try {
  if (!Object.hasOwn(commands, name ?? '')) throw new Refused(`There is no command "${name ?? ''}"`);
  console.log(await commands[name](open(), ...words));
} catch (e) {
  if (!(e instanceof Refused)) throw e;
  console.error(e.message);
  process.exitCode = 1;
}
