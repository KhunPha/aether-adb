import fs from 'node:fs/promises';
import path from 'node:path';

const DATA_DIR = path.resolve(import.meta.dirname, '../../data');

async function ensureDir() {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

export async function readJsonStore(name, fallbackFactory) {
  await ensureDir();
  const filePath = path.join(DATA_DIR, `${name}.json`);
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    if (err.code !== 'ENOENT') {
      throw err;
    }
    const initial = typeof fallbackFactory === 'function' ? fallbackFactory() : fallbackFactory;
    await writeJsonStore(name, initial);
    return initial;
  }
}

export async function writeJsonStore(name, data) {
  await ensureDir();
  const filePath = path.join(DATA_DIR, `${name}.json`);
  const tmpPath = `${filePath}.${Date.now()}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tmpPath, filePath);
  return data;
}
