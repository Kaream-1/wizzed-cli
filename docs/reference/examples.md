# Marked examples

An example runs in the final check only if a mark stands before it, alone on its line. The mark is an HTML comment, so readers do not see it.

| Mark | Meaning |
|---|---|
| `<!-- wz:run -->` | Each line of the next block is a command, and each must end with 0 |
| `<!-- wz:run exit=1 -->` | The last command must end with this code, the others with 0 |
| `<!-- wz:run with="program {file}" -->` | The program gets the block as a file. The file has the first word behind the fence as its ending |

**Stated output.** If the block begins with `$ `, only the lines with `$ ` are commands. The lines behind a command are its output and must agree. A line `...` stands for any lines. Spaces at the end of a line and empty lines at the beginning and end do not count.

This one is run each time the documents are checked:

<!-- wz:run -->
```console
$ node core/cli.js doctor --help
wz doctor [--agents | --isolation]
...
Every command accepts --json.
```

## Rules
- **No shell.** A command is a list of words, so an example gives the same result on every system. Quotes hold words together, a `\` at the end of a line joins it with the next one. A pipe, a variable or a `*` is reported as a fault of the example. `cd <folder>` works inside the project.
- Lines that begin with `#` are comments, unless the block states its output.
- Examples of one document run one after the other. What they make is removed at the end.
- One command may take two minutes.
- A program that this computer does not have gives `not_run`, not a fault.
- Blocks without a mark are counted and shown as not checked.
