import { describe, expect, it } from 'vitest';
import { makeQr, qrPath } from '../src/lib/qr';

// The finder squares in three corners: a dark ring, a light ring, then a dark 3x3 middle.
function hasFinder(grid: boolean[][], x0: number, y0: number) {
  for (let dy = 0; dy < 7; dy++)
    for (let dx = 0; dx < 7; dx++) {
      const ring = Math.max(Math.abs(dx - 3), Math.abs(dy - 3));
      if (grid[y0 + dy][x0 + dx] !== (ring !== 2)) return false;
    }
  return true;
}

describe('makeQr', () => {
  it('picks the smallest size that fits', () => {
    expect(makeQr('hi').length).toBe(21);
    expect(makeQr('https://bytesizedbuddies.org/admin/remote#ABCD').length).toBe(33);
  });

  it('draws the three corner squares', () => {
    const g = makeQr('https://example.org/admin/remote#KFPD');
    const n = g.length;
    expect(hasFinder(g, 0, 0)).toBe(true);
    expect(hasFinder(g, n - 7, 0)).toBe(true);
    expect(hasFinder(g, 0, n - 7)).toBe(true);
    expect(g[n - 8][8]).toBe(true); // the dark module the standard always sets
  });

  it('matches a known-good code for a short text', () => {
    // Checked by scanning with the macOS QR reader while building this.
    const rows = makeQr('https://bytesizedbuddies.org/admin/remote#ABCD').map((r) => r.map((b) => (b ? '1' : '0')).join(''));
    expect(rows[0]).toBe('111111101011010011111101001111111');
    expect(rows[1]).toBe('100000101110010010101101101000001');
  });

  it('refuses text that is too long', () => {
    expect(() => makeQr('x'.repeat(300))).toThrow();
  });

  it('turns the grid into one path', () => {
    expect(qrPath([[true, false], [false, true]], 1)).toBe('M1 1h1v1h-1zM2 2h1v1h-1z');
  });
});
