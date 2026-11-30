// Minecraft region files (r.X.Z.mca) and the compression they use: a compact pure-JS inflate (RFC 1951) with the
// zlib (RFC 1950) and gzip (RFC 1952) wrappers. Checksums are not verified (a corrupt chunk fails to parse instead).

const LBASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEXT = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DBASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DEXT = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const CLORD = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

// canonical Huffman table: count of codes per length + symbols ordered by code
function huff(lengths, off, n) {
  const count = new Uint16Array(16), offs = new Uint16Array(16), sym = new Uint16Array(n);
  for (let i = 0; i < n; i++) count[lengths[off + i]]++;
  count[0] = 0;
  for (let l = 1; l < 15; l++) offs[l + 1] = offs[l] + count[l];
  for (let i = 0; i < n; i++) { const l = lengths[off + i]; if (l) sym[offs[l]++] = i; }
  // 9-bit lookup of the short codes (bit-reversed, as they arrive): (symbol << 4) | length, 0 = use the slow path
  const fast = new Int32Array(512);
  let code = 0, si = 0;
  for (let l = 1; l <= 15; l++, code <<= 1) for (let c = 0; c < count[l]; c++, code++, si++) {
    if (l > 9) continue;
    let r = 0; for (let b = 0; b < l; b++) r |= ((code >> b) & 1) << (l - 1 - b);
    for (let f = r; f < 512; f += 1 << l) fast[f] = (sym[si] << 4) | l;
  }
  return { count, sym, fast };
}

let FIXED = null;
function fixedTables() {
  if (FIXED) return FIXED;
  const l = new Uint8Array(320);
  let i = 0;
  for (; i < 144; i++) l[i] = 8;
  for (; i < 256; i++) l[i] = 9;
  for (; i < 280; i++) l[i] = 7;
  for (; i < 288; i++) l[i] = 8;
  for (; i < 320; i++) l[i] = 5;
  FIXED = [huff(l, 0, 288), huff(l, 288, 30)];
  return FIXED;
}

// raw deflate stream src[pos..end) -> Uint8Array
export function inflateRaw(src, pos, end, sizeHint) {
  let out = new Uint8Array(sizeHint > 0 ? sizeHint : 65536), op = 0;
  let bb = 0, bc = 0, p = pos;
  const bits = (n) => {
    while (bc < n) { if (p >= end) throw new Error("inflate: truncated"); bb |= src[p++] << bc; bc += 8; }
    const v = bb & ((1 << n) - 1); bb >>>= n; bc -= n; return v;
  };
  const decode = (h) => {
    while (bc <= 24 && p < end) { bb |= src[p++] << bc; bc += 8; }
    if (bc >= 9) { const e = h.fast[bb & 511]; if (e) { const l = e & 15; bb >>>= l; bc -= l; return e >> 4; } }
    const count = h.count;
    let code = 0, first = 0, index = 0;
    for (let len = 1; len < 16; len++) {
      if (bc === 0) { if (p >= end) throw new Error("inflate: truncated"); bb = src[p++]; bc = 8; }
      code |= bb & 1; bb >>>= 1; bc--;
      const c = count[len];
      if (code - c < first) return h.sym[index + (code - first)];
      index += c; first = (first + c) << 1; code <<= 1;
    }
    throw new Error("inflate: bad code");
  };
  const grow = (n) => {
    if (op + n <= out.length) return;
    let m = out.length * 2; while (m < op + n) m *= 2;
    const o = new Uint8Array(m); o.set(out.subarray(0, op)); out = o;
  };
  let last;
  do {
    last = bits(1);
    const type = bits(2);
    if (type === 0) {
      bc -= bc & 7; p -= bc >> 3; bb = 0; bc = 0;   // give back the whole bytes read ahead
      if (p + 4 > end) throw new Error("inflate: truncated");
      const len = src[p] | (src[p + 1] << 8); p += 4;
      if (p + len > end) throw new Error("inflate: truncated");
      grow(len); out.set(src.subarray(p, p + len), op); op += len; p += len;
      continue;
    }
    let lt, dt;
    if (type === 1) [lt, dt] = fixedTables();
    else if (type === 2) {
      const nlen = bits(5) + 257, ndist = bits(5) + 1, ncode = bits(4) + 4;
      const lengths = new Uint8Array(320);
      for (let i = 0; i < ncode; i++) lengths[CLORD[i]] = bits(3);
      for (let i = ncode; i < 19; i++) lengths[CLORD[i]] = 0;
      const ct = huff(lengths, 0, 19);
      const ll = new Uint8Array(nlen + ndist);
      for (let i = 0; i < nlen + ndist;) {
        let s = decode(ct);
        if (s < 16) { ll[i++] = s; continue; }
        let v = 0, r;
        if (s === 16) { if (!i) throw new Error("inflate: bad lengths"); v = ll[i - 1]; r = 3 + bits(2); }
        else if (s === 17) r = 3 + bits(3);
        else r = 11 + bits(7);
        if (i + r > nlen + ndist) throw new Error("inflate: bad lengths");
        while (r--) ll[i++] = v;
      }
      lt = huff(ll, 0, nlen); dt = huff(ll, nlen, ndist);
    } else throw new Error("inflate: bad block type");
    for (;;) {
      let s = decode(lt);
      if (s < 256) { if (op >= out.length) grow(1); out[op++] = s; continue; }
      if (s === 256) break;
      s -= 257;
      if (s >= 29) throw new Error("inflate: bad length");
      const len = LBASE[s] + bits(LEXT[s]);
      const ds = decode(dt);
      if (ds >= 30) throw new Error("inflate: bad distance");
      const dist = DBASE[ds] + bits(DEXT[ds]);
      if (dist > op) throw new Error("inflate: distance too far");
      grow(len);
      for (let i = 0; i < len; i++, op++) out[op] = out[op - dist];
    }
  } while (!last);
  return out.subarray(0, op);
}

export function zlibInflate(src, pos = 0, end = src.length, hint) {
  if (end - pos < 2 || (src[pos] & 15) !== 8 || ((src[pos] << 8) | src[pos + 1]) % 31) throw new Error("zlib: bad header");
  if (src[pos + 1] & 32) throw new Error("zlib: preset dictionary");
  return inflateRaw(src, pos + 2, end, hint);
}

export function gunzip(src, pos = 0, end = src.length) {
  if (src[pos] !== 0x1f || src[pos + 1] !== 0x8b || src[pos + 2] !== 8) throw new Error("gzip: bad header");
  const flg = src[pos + 3];
  let p = pos + 10;
  if (flg & 4) p += 2 + (src[p] | (src[p + 1] << 8));
  if (flg & 8) { while (p < end && src[p]) p++; p++; }
  if (flg & 16) { while (p < end && src[p]) p++; p++; }
  if (flg & 2) p += 2;
  return inflateRaw(src, p, end, 4 * (end - pos));
}

// gzip, zlib or plain bytes (level.dat is gzip; some tools write it uncompressed)
export function unpackAny(src) {
  if (src.length > 2 && src[0] === 0x1f && src[1] === 0x8b) return gunzip(src);
  if (src.length > 2 && (src[0] & 15) === 8 && ((src[0] << 8) | src[1]) % 31 === 0) return zlibInflate(src);
  return src;
}

// One region file in memory. chunk(lx, lz) -> decompressed chunk NBT bytes, or null when the chunk is absent.
// Throws on a corrupt chunk (the caller skips it).
export class Region {
  constructor(bytes) {
    if (!bytes || bytes.length < 8192) throw new Error("region: too small");
    this.b = bytes;
  }
  has(lx, lz) {
    const i = 4 * ((lx & 31) + (lz & 31) * 32), b = this.b;
    return ((b[i] << 16) | (b[i + 1] << 8) | b[i + 2]) >= 2 && b[i + 3] > 0;
  }
  chunk(lx, lz) {
    const b = this.b, i = 4 * ((lx & 31) + (lz & 31) * 32);
    const sector = (b[i] << 16) | (b[i + 1] << 8) | b[i + 2];
    if (sector < 2 || !b[i + 3]) return null;
    const o = sector * 4096;
    if (o + 5 > b.length) throw new Error("region: chunk past end of file");
    const len = ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
    const kind = b[o + 4];
    if (len < 1 || o + 4 + len > b.length) throw new Error("region: bad chunk length");
    const s = o + 5, e = o + 4 + len;
    if (kind === 2) return zlibInflate(b, s, e, (e - s) * 6);
    if (kind === 1) return gunzip(b, s, e);
    if (kind === 3) return b.subarray(s, e);
    if (kind & 128) throw new Error("region: external chunk (.mcc) not supported");
    throw new Error("region: compression " + kind + " not supported");
  }
}
