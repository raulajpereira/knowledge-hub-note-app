import { createGunzip } from 'node:zlib';
import { Readable } from 'node:stream';

// A small streaming reader for the .tar.gz archives GitHub serves
// (codeload.github.com): ustar headers, GNU long names and pax paths. Only the
// entries `want(path)` accepts are kept in memory (the Markdown of a docs
// repository); everything else (images, binaries) is skipped as it streams by.

export type TarEntry = { path: string; data: Buffer };

const BLOCK = 512;
const str = (b: Buffer, at: number, len: number) => {
  const s = b.subarray(at, at + len);
  const z = s.indexOf(0);
  return (z >= 0 ? s.subarray(0, z) : s).toString('utf8');
};
const octal = (b: Buffer, at: number, len: number) => parseInt(str(b, at, len).trim() || '0', 8) || 0;

/** pax "key=value" records → the path, if one is given */
function paxPath(data: Buffer): string | null {
  const text = data.toString('utf8');
  let i = 0;
  while (i < text.length) {
    const sp = text.indexOf(' ', i);
    if (sp < 0) break;
    const len = parseInt(text.slice(i, sp), 10);
    if (!len) break;
    const rec = text.slice(sp + 1, i + len - 1);
    const eq = rec.indexOf('=');
    if (rec.slice(0, eq) === 'path') return rec.slice(eq + 1);
    i += len;
  }
  return null;
}

export async function readTarGz(
  input: Readable | AsyncIterable<Uint8Array>,
  want: (path: string) => boolean,
  { maxEntryBytes = 4 << 20, maxTotalBytes = 400 << 20 } = {},
): Promise<TarEntry[]> {
  const out: TarEntry[] = [];
  const gz = (input instanceof Readable ? input : Readable.from(input)).pipe(createGunzip());
  let buf: Buffer = Buffer.alloc(0);
  let total = 0;
  // the entry being read
  let need = 0; // bytes of data left (incl. padding) for the current entry
  let keep: Buffer[] | null = null;
  let keepLeft = 0;
  let curPath = '';
  let curType = '';
  let nextPath: string | null = null;
  let collect: Buffer[] = [];

  for await (const chunk of gz) {
    total += (chunk as Buffer).length;
    if (total > maxTotalBytes) throw new Error('archive too large');
    buf = buf.length ? Buffer.concat([buf, chunk as Buffer]) : (chunk as Buffer);
    while (true) {
      if (need > 0) {
        const take = Math.min(need, buf.length);
        if (!take) break;
        const piece = buf.subarray(0, take);
        if (keepLeft > 0) {
          const k = piece.subarray(0, Math.min(keepLeft, piece.length));
          (keep ?? collect).push(Buffer.from(k));
          keepLeft -= k.length;
        }
        buf = buf.subarray(take);
        need -= take;
        if (need === 0) {
          const data = Buffer.concat(keep ?? collect);
          if (curType === 'x' || curType === 'L') {
            nextPath = curType === 'x' ? paxPath(data) : str(data, 0, data.length);
          } else if (keep) out.push({ path: curPath, data });
          keep = null;
          collect = [];
        }
        continue;
      }
      if (buf.length < BLOCK) break;
      const h = buf.subarray(0, BLOCK);
      buf = buf.subarray(BLOCK);
      if (h.every((x) => x === 0)) continue; // end-of-archive padding
      const name = str(h, 0, 100);
      const prefix = str(h, 345, 155);
      const size = octal(h, 124, 12);
      curType = String.fromCharCode(h[156] || 48);
      curPath = nextPath ?? (prefix ? `${prefix}/${name}` : name);
      if (curType !== 'x' && curType !== 'L') nextPath = null;
      need = Math.ceil(size / BLOCK) * BLOCK;
      const isFile = curType === '0' || curType === '\0';
      if (curType === 'x' || curType === 'L') {
        keep = null;
        collect = [];
        keepLeft = size;
      } else if (isFile && size <= maxEntryBytes && want(curPath)) {
        keep = [];
        keepLeft = size;
      } else {
        keep = null;
        keepLeft = 0;
      }
      if (need === 0 && keep) {
        out.push({ path: curPath, data: Buffer.alloc(0) });
        keep = null;
      }
    }
  }
  return out;
}
