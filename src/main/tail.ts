// Session logs (.jsonl) only ever grow, and a long chat can reach gigabytes. A Tail remembers how far each file was
// read, together with what was worked out so far, so a periodic scan reads just the new lines instead of the whole file.
import fs from 'node:fs';

type Entry<S> = { ino: number; offset: number; mark: Buffer; state: S; used: number };
const CHUNK = 4 * 1024 * 1024; const MARK = 128; const KEEP_MS = 48 * 3600e3;

export class Tail<S> {
  private files = new Map<string, Entry<S>>();
  /** `line` gets raw bytes (a line can hold megabytes of base64): test with buf.includes() first, decode only on a match. */
  constructor(private fresh: () => S, private line: (s: S, l: Buffer) => void) {}

  async read(file: string): Promise<S> {
    const h = await fs.promises.open(file, 'r');
    try {
      const st = await h.stat();
      let e = this.files.get(file);
      if (e && !(e.ino === st.ino && st.size >= e.offset && await this.same(h, e))) e = undefined; // replaced, cut or rewritten → from the start
      this.files.delete(file); // put back only when the whole read worked
      e ??= { ino: st.ino, offset: 0, mark: Buffer.alloc(0), state: this.fresh(), used: 0 };
      let pos = e.offset; let rest: Buffer[] = [];
      while (pos < st.size) {
        const buf = Buffer.allocUnsafe(Math.min(CHUNK, st.size - pos));
        const { bytesRead } = await h.read(buf, 0, buf.length, pos);
        if (!bytesRead) break;
        const b = buf.subarray(0, bytesRead); let from = 0;
        for (let nl = b.indexOf(10); nl >= 0; nl = b.indexOf(10, from)) {
          const l = rest.length ? Buffer.concat([...rest, b.subarray(from, nl)]) : b.subarray(from, nl); rest = [];
          if (l.length) this.line(e.state, l);
          from = nl + 1; e.offset = pos + from;
        }
        if (from < b.length) rest.push(b.subarray(from));
        pos += bytesRead;
      }
      // Last line without a newline: take it if it is complete, otherwise it is still being written and is read next time.
      if (rest.length) {
        const l = Buffer.concat(rest); let whole = true; try { JSON.parse(l.toString('utf8')); } catch { whole = false; }
        if (whole) { this.line(e.state, l); e.offset = pos; }
      }
      const n = Math.min(MARK, e.offset); e.mark = Buffer.alloc(n);
      if (n) await h.read(e.mark, 0, n, e.offset - n);
      e.used = Date.now();
      if (e.used - st.mtimeMs < KEEP_MS) this.files.set(file, e); // finished chats are not kept in memory
      for (const [f, x] of this.files) if (e.used - x.used > KEEP_MS) this.files.delete(f);
      return e.state;
    } finally { await h.close(); }
  }

  /** The bytes just before the remembered position are unchanged, so the file was only added to. */
  private async same(h: fs.promises.FileHandle, e: Entry<S>) {
    if (!e.mark.length) return true;
    const b = Buffer.alloc(e.mark.length); await h.read(b, 0, b.length, e.offset - b.length);
    return b.equals(e.mark);
  }
}
