/**
 * The geometry of a virtual list, with no DOM: where each row starts, which rows a scroll position
 * shows. Rows start at an estimated height and take their measured one once drawn, so rows of any
 * height work; a Fenwick tree keeps every update and lookup at O(log n), so a list of millions stays
 * cheap.
 */
export class UiRowHeights {
  #tree: Float64Array;
  #sizes: Float64Array;
  #count = 0;

  readonly estimate: number;

  constructor(count: number, estimate: number) {
    this.estimate = estimate;
    this.#tree = new Float64Array(1);
    this.#sizes = new Float64Array(0);
    this.resize(count);
  }

  get count(): number {
    return this.#count;
  }

  /** Changes the number of rows; known heights of rows that stay are kept. */
  resize(count: number): void {
    const old = this.#sizes;
    this.#count = count;
    this.#sizes = new Float64Array(count).fill(this.estimate);
    this.#sizes.set(old.subarray(0, Math.min(count, old.length)));
    // Build the tree in O(n): each node adds itself to its parent.
    this.#tree = new Float64Array(count + 1);
    for (let i = 1; i <= count; i++) {
      this.#tree[i] = (this.#tree[i] as number) + (this.#sizes[i - 1] as number);
      const parent = i + (i & -i);
      if (parent <= count) this.#tree[parent] = (this.#tree[parent] as number) + (this.#tree[i] as number);
    }
  }

  /** Records the measured height of row `index`; returns how much the total changed. */
  set(index: number, height: number): number {
    if (index < 0 || index >= this.#count) return 0;
    const delta = height - (this.#sizes[index] as number);
    if (delta === 0) return 0;
    this.#sizes[index] = height;
    for (let i = index + 1; i <= this.#count; i += i & -i) this.#tree[i] = (this.#tree[i] as number) + delta;
    return delta;
  }

  height(index: number): number {
    return this.#sizes[index] ?? this.estimate;
  }

  /** Where row `index` starts (the sum of the rows before it); `count` gives the total height. */
  offset(index: number): number {
    let sum = 0;
    for (let i = Math.min(index, this.#count); i > 0; i -= i & -i) sum += this.#tree[i] as number;
    return sum;
  }

  get total(): number {
    return this.offset(this.#count);
  }

  /** The row at position `y` (the last row past the end, 0 before the start). */
  indexAt(y: number): number {
    if (this.#count === 0) return 0;
    let pos = 0;
    let rest = y;
    let step = 1;
    while (step * 2 <= this.#count) step *= 2;
    for (; step > 0; step >>= 1) {
      const next = pos + step;
      if (next <= this.#count && (this.#tree[next] as number) <= rest) {
        pos = next;
        rest -= this.#tree[next] as number;
      }
    }
    return Math.min(pos, this.#count - 1);
  }

  /** The rows to draw for a viewport at `top` of `height`, with `overscan` rows either side. */
  range(top: number, height: number, overscan = 4): { start: number; end: number } {
    if (this.#count === 0) return { start: 0, end: 0 };
    const first = this.indexAt(Math.max(0, top));
    const last = this.indexAt(Math.max(0, top + height));
    return { start: Math.max(0, first - overscan), end: Math.min(this.#count, last + 1 + overscan) };
  }
}
