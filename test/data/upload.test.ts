import { test } from "node:test";
import assert from "node:assert/strict";
import { UiProblem } from "../../src/core/problem.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import { memoryUploads, withUploads } from "../../src/components/file/memory-uploads.ts";
import type { UiAdapter } from "../../src/data/types.ts";
import { uploadFile, uploadKey } from "../../src/components/file/upload.ts";

const file = (text: string, name = "a.txt"): File => new File([text], name, { type: "text/plain", lastModified: 1 });

/** A memory adapter whose chunk calls can fail: the network drops before or after the server stores the chunk. */
function flaky(chunkSize: number, fail: (index: number, call: number) => "before" | "after" | null) {
  const mem = memoryUploads({ chunkSize });
  const puts: number[] = [];
  const states: number[] = [];
  let call = 0;
  const adapter = withUploads(new UiMemoryAdapter(), {
    ...mem,
    uploadState: async (id: string) => {
      const s = await mem.uploadState(id);
      states.push(s.received.length);
      return s;
    },
    putChunk: async (id: string, i: number, bytes: Blob) => {
      const how = fail(i, call++);
      if (how === "before") throw new TypeError("Failed to fetch");
      puts.push(i);
      await mem.putChunk(id, i, bytes);
      if (how === "after") throw new TypeError("Failed to fetch");
    },
  });
  return { adapter, puts, states, mem };
}

test("upload: chunks of the server's size, progress, one chunk for a small file", async () => {
  const mem = withUploads(new UiMemoryAdapter(), memoryUploads({ chunkSize: 4 }));
  const progress: number[] = [];
  const ref = await uploadFile(mem, file("hello world"), { onProgress: (sent) => progress.push(sent) });
  assert.equal(ref.size, 11);
  assert.equal(ref.name, "a.txt");
  assert.equal(ref.type, "text/plain");
  assert.match(ref.id, /^f\d+$/);
  assert.equal(progress[0], 0);
  assert.equal(progress.at(-1), 11);
  const small = await uploadFile(withUploads(new UiMemoryAdapter()), file("hi"));
  assert.equal(small.size, 2);
});

test("upload: a network drop mid-way; the server is asked what it holds and only the missing chunks go again", async () => {
  // 10 chunks; chunk 3 is stored but its answer is lost, chunk 6 never arrives, once each.
  const failed = new Set<number>();
  const once = (i: number, how: "before" | "after") => (failed.has(i) ? null : (failed.add(i), how));
  const { adapter, puts, states } = flaky(2, (i) => (i === 3 ? once(3, "after") : i === 6 ? once(6, "before") : null));
  const ref = await uploadFile(adapter, file("abcdefghijklmnopqrst"), { parallel: 2, backoff: () => 1 });
  assert.equal(ref.size, 20);
  assert.ok(states.length >= 1, "asked the server after the failure");
  assert.equal(puts.filter((i) => i === 3).length, 1, "chunk 3 was not sent twice: the server had it");
  assert.equal(puts.filter((i) => i === 6).length, 1);
  assert.deepEqual([...new Set(puts)].sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test("upload: resumes a kept uploadId after a reload; a 4xx is not tried again; tries run out", async () => {
  const kept = new Map<string, string>();
  const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
  const f = file("0123456789", "big.bin");
  // The first page dies after chunk 2 (every later chunk fails and the tries run out).
  const first = flaky(2, (i) => (i >= 3 ? "before" : null));
  await assert.rejects(uploadFile(first.adapter, f, { store, parallel: 1, tries: 2, backoff: () => 1 }), TypeError);
  assert.ok(kept.has(uploadKey(f)));
  // The reloaded page sends only chunks 3 and 4 to the same upload.
  const { mem } = first;
  const puts: number[] = [];
  const again: UiAdapter = withUploads(new UiMemoryAdapter(), {
    ...mem,
    startUpload: () => {
      throw new Error("no new upload");
    },
    putChunk: (id: string, i: number, b: Blob) => (puts.push(i), mem.putChunk(id, i, b)),
  });
  const ref = await uploadFile(again, f, { store });
  assert.deepEqual(puts.sort(), [3, 4]);
  assert.equal(ref.size, 10);
  assert.equal(kept.size, 0, "forgotten once complete");
  // A 4xx answer fails at once.
  let calls = 0;
  const strict = withUploads(new UiMemoryAdapter(), {
    ...memoryUploads({ chunkSize: 4 }),
    putChunk: async () => {
      calls++;
      throw new UiProblem(413, [], "too large");
    },
  });
  await assert.rejects(uploadFile(strict, f, { backoff: () => 1 }), UiProblem);
  assert.equal(calls, 3, "one try per worker, no retries");
});

test("upload: cancelled by the signal", async () => {
  const ac = new AbortController();
  const { adapter } = flaky(1, (_i, call) => {
    if (call === 2) ac.abort(new Error("cancelled"));
    return null;
  });
  await assert.rejects(uploadFile(adapter, file("abcdefgh"), { signal: ac.signal, parallel: 1 }), /cancelled/);
});
