'use strict';
// Planted examples for the comparison of readers of examples and for T1-31. Each case is a document in a project that holds `files`, and says
// what a checker must find: "right", "wrong" with the kind of fault, "not_run", or "none" if the document has no example with the mark.
const files = {
  'tool.js': "const [what, ...rest] = process.argv.slice(2);\nif (what === 'say') console.log(rest.join('\\n'));\nelse if (what === 'warn') console.error(rest.join(' '));\nelse if (what === 'end') process.exit(+rest[0]);\nelse if (what === 'make') require('fs').writeFileSync(rest[0], 'x');\nelse if (what === 'has') process.exit(require('fs').existsSync(rest[0]) ? 0 : 7);\nelse if (what === 'words') console.log(JSON.stringify(rest));\nelse if (what === 'where') console.log(require('path').basename(process.cwd()));\n",
  'part/note.txt': 'x\n',
};
const block = (text, info = 'sh') => `\`\`\`${info}\n${text}\n\`\`\``, marked = (text, more = '', info) => `Text.\n\n<!-- wz:run${more} -->\n${block(text, info)}\n`;
const cases = {
  'a command that works': [marked('node tool.js say hello'), 'right'],
  'a command that fails': [marked('node tool.js end 3'), 'wrong', 'exit 3'],
  'the second of three commands fails': [marked('node tool.js end 0\nnode tool.js end 2\nnode tool.js end 0'), 'wrong', 'exit 2'],
  'a stated exit code': [marked('node tool.js end 1', ' exit=1'), 'right'],
  'a stated exit code that does not come': [marked('node tool.js end 0', ' exit=1'), 'wrong', 'exit 0'],
  'an earlier command must still end with 0': [marked('node tool.js end 1\nnode tool.js end 1', ' exit=1'), 'wrong', 'exit 1'],
  'the stated output': [marked('$ node tool.js say one two\none\ntwo', '', 'console'), 'right'],
  'another output than stated': [marked('$ node tool.js say one two\none\nthree', '', 'console'), 'wrong', 'output'],
  'less output than stated': [marked('$ node tool.js say one\none\ntwo', '', 'console'), 'wrong', 'output'],
  'more output than stated': [marked('$ node tool.js say one two\none', '', 'console'), 'wrong', 'output'],
  'output with a gap': [marked('$ node tool.js say one two three\none\n...\nthree', '', 'console'), 'right'],
  'output with a gap that does not end so': [marked('$ node tool.js say one two three\none\n...\ntwo', '', 'console'), 'wrong', 'output'],
  'output on the error channel': [marked('$ node tool.js warn careful\ncareful', '', 'console'), 'right'],
  'two commands with their output': [marked('$ node tool.js say a\na\n$ node tool.js say b\nc', '', 'console'), 'wrong', 'output'],
  'a comment and an empty line': [marked('# First this\n\nnode tool.js say hello'), 'right'],
  'quotes hold words together': [marked('$ node tool.js words \'a b\' "c d" e\n["a b","c d","e"]', '', 'console'), 'right'],
  'a line that goes on': [marked('$ node tool.js words a \\\n    b\n["a","b"]', '', 'console'), 'right'],
  'cd into a folder of the project': [marked('$ cd part\n$ node ../tool.js where\npart', '', 'console'), 'right'],
  'cd out of the project': [marked('cd ..\nnode tool.js end 0'), 'wrong', 'cd'],
  'a pipe': [marked('node tool.js say a | node tool.js end 0'), 'wrong', 'shell'],
  'a variable': [marked('node tool.js say $HOME'), 'wrong', 'shell'],
  'a program for the block': [marked('if (1 + 1 !== 2) process.exit(1);', ' with="node {file}"', 'js'), 'right'],
  'a program for a block that is wrong': [marked('throw new Error("wrong");', ' with="node {file}"', 'js'), 'wrong', 'exit 1'],
  'a program that is not here': [marked('no-such-program-of-wizzed --help'), 'not_run'],
  'the mark without a block': ['<!-- wz:run -->\n\nText.\n\n' + block('node tool.js end 0'), 'wrong', 'mark'],
  'a mark with a word that is not known': [marked('node tool.js end 0', ' exist=1'), 'wrong', 'mark'],
  'a block without a command': [marked('# only a comment'), 'wrong', 'mark'],
  'an example without the mark': [block('node tool.js end 3'), 'none'],
  'a mark inside a block of code': [block('<!-- wz:run -->', 'md') + '\n\n' + block('node tool.js end 3'), 'none'],
  'a later example uses what an earlier one made': [marked('node tool.js make made.txt') + '\n' + marked('node tool.js has made.txt'), 'right'],
};
module.exports = { files, cases };
