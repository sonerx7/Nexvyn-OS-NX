// Big-endian (Java Edition) NBT reader. Compounds -> plain objects, lists -> arrays, byte/int arrays -> typed arrays.
// Longs (rare outside arrays) become Numbers; a LongArray becomes a Uint32Array of [hi, lo] pairs (no BigInt: slow).

function str(r) {
  const n = r.dv.getUint16(r.p); r.p += 2;
  const b = r.b, e = r.p + n;
  if (e > b.length) throw new Error("nbt: truncated");
  let s = "";
  for (let i = r.p; i < e;) {
    const c = b[i++];
    if (c < 0x80) s += String.fromCharCode(c);
    else if (c < 0xe0) s += String.fromCharCode(((c & 31) << 6) | (b[i++] & 63));
    else { s += String.fromCharCode(((c & 15) << 12) | ((b[i] & 63) << 6) | (b[i + 1] & 63)); i += 2; }
  }
  r.p = e;
  return s;
}

function len(r, size) {
  const n = r.dv.getInt32(r.p); r.p += 4;
  if (n < 0 || r.p + n * size > r.b.length) throw new Error("nbt: bad length");
  return n;
}

function payload(r, t, depth) {
  const dv = r.dv;
  let v, n;
  switch (t) {
    case 1: v = dv.getInt8(r.p); r.p += 1; return v;
    case 2: v = dv.getInt16(r.p); r.p += 2; return v;
    case 3: v = dv.getInt32(r.p); r.p += 4; return v;
    case 4: v = dv.getInt32(r.p) * 4294967296 + dv.getUint32(r.p + 4); r.p += 8; return v;
    case 5: v = dv.getFloat32(r.p); r.p += 4; return v;
    case 6: v = dv.getFloat64(r.p); r.p += 8; return v;
    case 7: n = len(r, 1); v = new Int8Array(r.b.buffer.slice(r.b.byteOffset + r.p, r.b.byteOffset + r.p + n)); r.p += n; return v;
    case 8: return str(r);
    case 9: {
      if (depth > 64) throw new Error("nbt: too deep");
      const et = r.b[r.p++]; n = len(r, 1);
      const a = new Array(n);
      for (let i = 0; i < n; i++) a[i] = payload(r, et, depth + 1);
      return a;
    }
    case 10: {
      if (depth > 64) throw new Error("nbt: too deep");
      const o = {};
      for (;;) {
        if (r.p >= r.b.length) throw new Error("nbt: truncated");
        const ct = r.b[r.p++];
        if (ct === 0) return o;
        const name = str(r);
        o[name] = payload(r, ct, depth + 1);
      }
    }
    case 11: n = len(r, 4); v = new Int32Array(n); for (let i = 0; i < n; i++) v[i] = dv.getInt32(r.p + 4 * i); r.p += 4 * n; return v;
    case 12: n = len(r, 8); v = new Uint32Array(2 * n); for (let i = 0; i < 2 * n; i++) v[i] = dv.getUint32(r.p + 4 * i); r.p += 8 * n; return v;
    default: throw new Error("nbt: bad tag " + t);
  }
}

// bytes: Uint8Array of uncompressed NBT. Returns the root compound.
export function readNBT(bytes) {
  const r = { b: bytes, dv: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), p: 0 };
  const t = bytes[r.p++];
  if (t !== 10) throw new Error("nbt: root is not a compound");
  str(r);
  return payload(r, 10, 0);
}
