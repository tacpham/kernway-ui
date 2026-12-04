/**
 * mapAdapter: changes records on their way between a backend and the UI, for a backend whose data
 * is not in the shape the schema has (architecture.md 6.7). The UI and the schema keep one shape
 * (dates as ISO strings, say); the adapter turns the backend's (epoch seconds) into it and back.
 *
 *   const adapter = mapAdapter(restAdapter, {
 *     read: (resource, r) => ({ ...r, createdAt: new Date(Number(r.createdAt) * 1000).toISOString() }),
 *     write: (resource, r) => ({ ...r, createdAt: Date.parse(String(r.createdAt)) / 1000 }),
 *     filter: (resource, f) => f,   // filter values the UI sends, in the backend's shape
 *   });
 */
import type { UiAdapter, UiFilter, UiRecord } from "./types.ts";

export interface UiAdapterMap {
  /** A record from the backend, into the UI's shape. */
  read?(resource: string, record: UiRecord): UiRecord;
  /** A record from the UI (create, update), into the backend's shape. */
  write?(resource: string, record: UiRecord): UiRecord;
  /** A list's filter from the UI, into the backend's shape. */
  filter?(resource: string, filter: UiFilter): UiFilter;
}

export function mapAdapter(inner: UiAdapter, map: UiAdapterMap): UiAdapter {
  const read = (resource: string, r: UiRecord): UiRecord => (map.read ? map.read(resource, r) : r);
  const write = (resource: string, r: UiRecord): UiRecord => (map.write ? map.write(resource, r) : r);
  return {
    async list(resource, query, opts) {
      const q = query.filter && map.filter ? { ...query, filter: map.filter(resource, query.filter) } : query;
      const page = await inner.list(resource, q, opts);
      return { ...page, items: page.items.map((r) => read(resource, r)) };
    },
    async get(resource, id, opts) {
      return read(resource, await inner.get(resource, id, opts));
    },
    async create(resource, data) {
      return read(resource, await inner.create(resource, write(resource, data)));
    },
    async update(resource, id, data, version) {
      return read(resource, await inner.update(resource, id, write(resource, data), version));
    },
    remove: (resource, id, version) => inner.remove(resource, id, version),
  };
}
