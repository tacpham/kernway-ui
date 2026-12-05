// The named functions the reference apps' schemas call: loaded by the pages (ui-context's registry)
// and by the backend, so a computed value is the same on both sides.
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export const functions = {
  computes: {
    /** An order line: quantity × unit price, less its discount (a percent). */
    lineTotal: (qty, price, discount) => Math.round(num(qty) * num(price) * (100 - num(discount))) / 100,
    /** An order: the sum of its lines' totals. */
    orderTotal: (lines) => (Array.isArray(lines) ? lines.reduce((n, l) => n + num(l?.total), 0) : 0),
  },
  /** Bulk actions (the backend only). */
  actions: {
    archive: (p) => ({ ...p, status: "archived" }),
    activate: (p) => ({ ...p, status: "active" }),
  },
};
