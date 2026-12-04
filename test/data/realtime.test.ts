import assert from "node:assert/strict";
import { test } from "node:test";
import { UiDataClient, type UiChange } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import { parseChange, uiEvents, type UiEventSourceLike } from "../../src/data/realtime.ts";

class FakeSource implements UiEventSourceLike {
  onopen: ((e: Event) => void) | null = null;
  onerror: ((e: Event) => void) | null = null;
  closed = false;
  readonly listeners = new Map<string, (e: MessageEvent) => void>();
  readonly url: string;
  constructor(url: string) {
    this.url = url;
  }
  addEventListener(type: string, l: (e: MessageEvent) => void): void {
    this.listeners.set(type, l);
  }
  close(): void {
    this.closed = true;
  }
  send(data: unknown): void {
    this.listeners.get("change")?.({ data: typeof data === "string" ? data : JSON.stringify(data) } as MessageEvent);
  }
}

test("realtime: parseChange keeps well-formed changes only", () => {
  assert.deepEqual(parseChange('{"resource":"orders","op":"update","id":"a1","version":8}'), { resource: "orders", op: "update", id: "a1", version: 8 });
  assert.deepEqual(parseChange('{"resource":"orders","op":"create","id":5}'), { resource: "orders", op: "create", id: 5 });
  assert.equal(parseChange('{"resource":"orders","op":"rename","id":1}'), null);
  assert.equal(parseChange('{"op":"update","id":1}'), null);
  assert.equal(parseChange("not json"), null);
});

test("realtime: changes reach the client; updates re-read, creations only tell; own echoes ignored; reconnect re-reads", async () => {
  const adapter = new UiMemoryAdapter({ orders: [{ id: 1, code: "A", version: 1 }], notes: [] });
  let reads = 0;
  const list = adapter.list.bind(adapter);
  adapter.list = (...a: Parameters<typeof list>) => (reads++, list(...a));
  const client = new UiDataClient(adapter);
  let source!: FakeSource;
  const live = uiEvents(client, { url: "/api/ui-events", resources: ["orders"], connect: (u) => (source = new FakeSource(u)) });
  assert.equal(source.url, "/api/ui-events?resources=orders");
  assert.equal(live.status.peek(), "connecting");
  source.onopen?.(new Event("open"));
  assert.equal(live.status.peek(), "open");
  const heard: UiChange[] = [];
  client.onChange((c) => heard.push(c));
  const rev = client.revision("orders");

  await client.list("orders");
  await client.list("orders");
  assert.equal(reads, 1);
  // Someone else creates: listeners hear it, the cache stays.
  source.send({ resource: "orders", op: "create", id: 2, version: 1 });
  await client.list("orders");
  assert.equal(reads, 1);
  assert.equal(heard.length, 1);
  // Someone else updates: the cache goes, the revision grows.
  const before = rev.peek();
  source.send({ resource: "orders", op: "update", id: 1, version: 2 });
  assert.equal(rev.peek(), before + 1);
  await client.list("orders");
  assert.equal(reads, 2);
  // Another resource, or a bad event: nothing.
  source.send({ resource: "notes", op: "update", id: 9 });
  source.send("{oops");
  assert.equal(heard.length, 2);
  // Our own write's echo is ignored, a newer version is not.
  const saved = await client.save("orders", { id: 1, code: "B", version: 1 });
  const echoes = heard.length;
  source.send({ resource: "orders", op: "update", id: 1, version: saved["version"] });
  assert.equal(heard.length, echoes);
  source.send({ resource: "orders", op: "update", id: 1, version: Number(saved["version"]) + 1 });
  assert.equal(heard.length, echoes + 1);
  // Someone else's delete of a record we wrote is heard; our own delete is not.
  source.send({ resource: "orders", op: "delete", id: 1 });
  assert.equal(heard.at(-1)?.op, "delete");
  const n = heard.length;
  await client.remove("orders", 1, Number(saved["version"]));
  source.send({ resource: "orders", op: "delete", id: 1 });
  assert.equal(heard.length, n);
  // A drop, then back: everything listened to is read again.
  await client.list("orders");
  const r = reads;
  source.onerror?.(new Event("error"));
  assert.equal(live.status.peek(), "lost");
  source.onopen?.(new Event("open"));
  await client.list("orders");
  assert.equal(reads, r + 1);
  live.close();
  assert.ok(source.closed);
});
