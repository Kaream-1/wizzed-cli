import { commands } from './commands/index.ts';
import { open } from './office.ts';
import { Refused } from './refused.ts';

const [name = '', ...words] = process.argv.slice(2), command = commands[name];
try {
  if (!command) throw new Refused(`There is no command "${name}": ${Object.keys(commands).join(', ')}`);
  console.log(command(open(), words));
} catch (e) {
  if (!(e instanceof Refused)) throw e;
  console.error(e.message);
  process.exitCode = 1;
}
