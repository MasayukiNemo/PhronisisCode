export interface CscSample {
  wheelRev?: number;
  wheelTime?: number;
  crankRev?: number;
  crankTime?: number;
}

type Binary = Uint8Array | DataView;

function toView(input: Binary): DataView {
  return input instanceof DataView
    ? input
    : new DataView(input.buffer, input.byteOffset, input.byteLength);
}

/** Parse a Bluetooth CSC Measurement (0x2A5B) notification. Little endian. */
export function parseCscMeasurement(input: Binary): CscSample {
  const view = toView(input);
  if (view.byteLength < 1) return {};
  const flags = view.getUint8(0);
  let off = 1;
  const out: CscSample = {};
  if (flags & 0x01) {
    if (view.byteLength < off + 6) return out;
    out.wheelRev = view.getUint32(off, true);
    out.wheelTime = view.getUint16(off + 4, true);
    off += 6;
  }
  if (flags & 0x02) {
    if (view.byteLength < off + 4) return out;
    out.crankRev = view.getUint16(off, true);
    out.crankTime = view.getUint16(off + 2, true);
  }
  return out;
}

/**
 * Turn consecutive crank samples into cadence.
 * The sensor reports cumulative revolutions and the last crank event time
 * (1/1024 s, 16-bit wrapping). The first sample only establishes a baseline.
 */
export class CadenceCalculator {
  private prev: { rev: number; time: number } | null = null;

  push(sample: CscSample): number | null {
    if (sample.crankRev === undefined || sample.crankTime === undefined) return null;
    const cur = { rev: sample.crankRev, time: sample.crankTime };
    const prev = this.prev;
    this.prev = cur;
    if (!prev) return null;
    const dRev = (cur.rev - prev.rev + 0x10000) % 0x10000;
    const dTime = (cur.time - prev.time + 0x10000) % 0x10000;
    if (dTime === 0) return null;
    // The CSC profile has no direction bit. A half-range jump means backward pedaling.
    if (dRev > 0x8000) return 0;
    const rpm = (dRev / (dTime / 1024)) * 60;
    return Math.max(0, Math.min(240, rpm));
  }

  reset(): void {
    this.prev = null;
  }
}
