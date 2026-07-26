/**
 * §2 — A project is just a folder. No manifest, no proprietary format.
 */
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';

export interface PageEntry {
  /** Path relative to the project root, always with forward slashes. */
  path: string;
  /** File name without the extension, for display. */
  name: string;
}

export interface ProjectInfo {
  dir: string;
  name: string;
  pages: PageEntry[];
  stylesheets: string[];
}

const IGNORED_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.next', '.cache']);
const MAX_DEPTH = 4;

async function walk(root: string, dir: string, depth: number, out: string[]): Promise<void> {
  if (depth > MAX_DEPTH) return;
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      await walk(root, full, depth + 1, out);
    } else if (entry.isFile()) {
      out.push(relative(root, full).split(sep).join('/'));
    }
  }
}

export async function scanProject(dir: string): Promise<ProjectInfo> {
  const root = resolve(dir);
  const files: string[] = [];
  await walk(root, root, 0, files);

  const pages = files
    .filter((f) => f.toLowerCase().endsWith('.html') || f.toLowerCase().endsWith('.htm'))
    .sort((a, b) => {
      // index.html first, then alphabetical: the home page is where you start.
      const ia = a === 'index.html' ? 0 : 1;
      const ib = b === 'index.html' ? 0 : 1;
      return ia - ib || a.localeCompare(b);
    })
    .map((path) => ({ path, name: path.replace(/\.html?$/i, '') }));

  return {
    dir: root,
    name: root.split(sep).filter(Boolean).pop() ?? root,
    pages,
    stylesheets: files.filter((f) => f.toLowerCase().endsWith('.css')).sort(),
  };
}

/** Resolve a project-relative path, refusing anything that escapes the folder. */
export function resolveInProject(dir: string, relPath: string): string {
  const root = resolve(dir);
  const full = resolve(root, relPath);
  if (full !== root && !full.startsWith(root + sep)) {
    throw new Error(`Path escapes the project: ${relPath}`);
  }
  return full;
}

export async function readProjectFile(dir: string, relPath: string): Promise<string> {
  return readFile(resolveInProject(dir, relPath), 'utf8');
}

export async function writeProjectFile(dir: string, relPath: string, text: string): Promise<void> {
  await writeFile(resolveInProject(dir, relPath), text, 'utf8');
}

export async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}
