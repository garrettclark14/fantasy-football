/** Tiny JSON-file persistence (atomic writes). No native deps, works on Windows/macOS/Linux. */
import fs from 'node:fs';
import path from 'node:path';

export class JsonStore {
  constructor(readonly dir: string) { fs.mkdirSync(dir, { recursive: true }); }
  read<T>(name: string, fallback: T): T {
    try { return JSON.parse(fs.readFileSync(path.join(this.dir, name), 'utf8')) as T; } catch { return fallback; }
  }
  write(name: string, data: unknown) {
    const file = path.join(this.dir, name);
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, file);
  }
  append(name: string, line: unknown) { fs.appendFileSync(path.join(this.dir, name), JSON.stringify(line) + '\n'); }
  readLines<T>(name: string, limit = 500): T[] {
    try {
      const lines = fs.readFileSync(path.join(this.dir, name), 'utf8').trim().split('\n').filter(Boolean);
      return lines.slice(-limit).map((l) => JSON.parse(l) as T).reverse();
    } catch { return []; }
  }
}
