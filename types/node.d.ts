// Minimal declarations for the Node built-ins that tools/ and test/ use.
// Kept in the repo so the only dev dependency stays `typescript`. Add a member when a tool needs it.

interface ImportMeta { readonly dirname: string; readonly filename: string }

declare var process: {
  argv: string[];
  env: Record<string, string | undefined>;
  exitCode: number | undefined;
  cwd(): string;
  exit(code?: number): never;
  on(event: "SIGINT" | "SIGTERM", listener: () => void): void;
  stdout: { write(s: string): boolean };
  stderr: { write(s: string): boolean };
};

declare module "node:test" {
  type TestFn = (t: unknown) => void | Promise<void>;
  export function test(name: string, fn: TestFn): Promise<void>;
  export function describe(name: string, fn: () => void): void;
  export { test as it };
}

declare module "node:assert/strict" {
  interface Assert {
    (value: unknown, message?: string): asserts value;
    equal<T>(actual: unknown, expected: T, message?: string): asserts actual is T;
    notEqual(actual: unknown, expected: unknown, message?: string): void;
    deepEqual<T>(actual: unknown, expected: T, message?: string): asserts actual is T;
    ok(value: unknown, message?: string): asserts value;
    throws(fn: () => unknown, expected?: RegExp | Function | object, message?: string): void;
    rejects(fn: Promise<unknown> | (() => Promise<unknown>), expected?: RegExp | Function | object): Promise<void>;
    match(value: string, re: RegExp, message?: string): void;
  }
  const assert: Assert;
  export default assert;
}

declare module "node:fs" {
  export interface Stats { isDirectory(): boolean; isFile(): boolean; size: number }
  export interface Dirent { name: string; isDirectory(): boolean; isFile(): boolean }
  export function existsSync(path: string): boolean;
  export function readFileSync(path: string): Uint8Array;
  export function readFileSync(path: string, encoding: "utf8"): string;
  export function writeFileSync(path: string, data: string | Uint8Array): void;
  export function readdirSync(path: string, options: { withFileTypes: true }): Dirent[];
  export function statSync(path: string): Stats;
  export function mkdirSync(path: string, options?: { recursive?: boolean }): void;
  export function mkdtempSync(prefix: string): string;
  export function rmSync(path: string, options?: { recursive?: boolean; force?: boolean }): void;
  export function copyFileSync(from: string, to: string): void;
  export function watch(path: string, options: { recursive?: boolean }, listener: (event: string, file: string | null) => void): { close(): void };
}

declare module "node:os" {
  export function tmpdir(): string;
}

declare module "node:path" {
  export function join(...parts: string[]): string;
  export function resolve(...parts: string[]): string;
  export function relative(from: string, to: string): string;
  export function basename(p: string, ext?: string): string;
  export function dirname(p: string): string;
  export function extname(p: string): string;
  export function normalize(p: string): string;
  export const sep: string;
}

declare module "node:url" {
  export function fileURLToPath(url: string | URL): string;
}

declare module "node:zlib" {
  export function gzipSync(data: Uint8Array, options?: { level?: number }): Uint8Array;
  export function inflateSync(data: Uint8Array): Uint8Array;
  export function deflateSync(data: Uint8Array, options?: { level?: number }): Uint8Array;
}

declare module "node:child_process" {
  export interface SpawnSyncResult { status: number | null; error?: Error }
  export interface ChildProcess { kill(signal?: string): boolean; on(event: "exit", fn: (code: number | null) => void): void }
  export function spawnSync(command: string, args: string[], options?: { stdio?: "inherit" | "pipe"; shell?: boolean }): SpawnSyncResult;
  export function spawn(command: string, args: string[], options?: { stdio?: "inherit" | "pipe" }): ChildProcess;
}

declare module "node:http" {
  export interface IncomingMessage extends AsyncIterable<Uint8Array> { url?: string; method?: string; headers: Record<string, string | string[] | undefined> }
  export interface ServerResponse {
    statusCode: number;
    setHeader(name: string, value: string | number): void;
    end(data?: string | Uint8Array): void;
  }
  export interface Server { listen(port: number, host: string, cb?: () => void): Server; close(): void; on(event: "error", cb: (e: Error & { code?: string }) => void): Server }
  export function createServer(handler: (req: IncomingMessage, res: ServerResponse) => void): Server;
}
