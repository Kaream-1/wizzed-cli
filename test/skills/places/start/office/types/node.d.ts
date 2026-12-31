// Only what this project uses of Node, so that it needs no package.
declare module 'node:test' { export function test(name: string, work: () => void | Promise<void>): void; }
declare module 'node:assert/strict' {
  const assert: { equal(is: unknown, should: unknown, why?: string): void; deepEqual(is: unknown, should: unknown, why?: string): void; match(is: string, should: RegExp): void; throws(work: () => unknown, should?: RegExp): void };
  export default assert;
}
declare module 'node:fs' { export function readFileSync(file: URL, encoding: 'utf8'): string; }
declare class URL { constructor(path: string, base: string); }
interface ImportMeta { url: string; main: boolean; }
declare const process: { argv: string[]; exitCode: number | undefined };
declare const console: { log(text: string): void; error(text: string): void };
