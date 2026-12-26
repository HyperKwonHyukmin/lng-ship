// Tables of numbers worked out beforehand, read by linear interpolation in up to five directions.
// Past the end of an axis the edge value holds.

export class Table {
  constructor({ unit, axes, rows }) {
    this.unit = unit;
    this.axes = axes.map((a) => Float64Array.from(a.at));
    this.values = Float64Array.from(rows.flat());
    this.strides = new Array(axes.length);
    let step = 1;
    for (let i = axes.length - 1; i >= 0; i--) { this.strides[i] = step; step *= this.axes[i].length; }
    if (step !== this.values.length) throw new Error(`Table holds ${this.values.length} numbers, its axes need ${step}`);
  }

  at(...place) {
    let corners = [[0, 1]]; // [index into values, weight]
    for (let i = 0; i < this.axes.length; i++) {
      const axis = this.axes[i], q = place[i], last = axis.length - 1;
      let k = 0, f = 0;
      if (q >= axis[last]) k = last;
      else if (q > axis[0]) {
        let lo = 0, hi = last;
        while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (axis[mid] <= q) lo = mid; else hi = mid; }
        k = lo; f = (q - axis[lo]) / (axis[hi] - axis[lo]);
      } else if (Number.isNaN(q)) return NaN;
      const s = this.strides[i], next = [];
      for (const [at, w] of corners) {
        next.push([at + k * s, w * (1 - f)]);
        if (f > 0) next.push([at + (k + 1) * s, w * f]);
      }
      corners = next;
    }
    let sum = 0;
    for (const [at, w] of corners) sum += this.values[at] * w;
    return sum;
  }
}

/** Every table of a data file (already parsed JSON), as { name: Table }. */
export function tablesOf(file) {
  return Object.fromEntries(Object.entries(file.tables).map(([name, t]) => [name, new Table(t)]));
}

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const RAD = Math.PI / 180;
export const G = 9.80665; // m/s2
