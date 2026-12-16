import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

export function verifyDocsDist(distDir, base) {
  if (!base?.startsWith('/') || base.endsWith('/')) {
    throw new Error('Base must start with / and have no trailing slash');
  }
  const root = realpathSync(distDir);
  if (!statSync(join(root, 'index.html')).isFile()) {
    throw new Error('Missing index.html');
  }
  const assets = [];
  let hasGeneratedAsset = false;
  const htmlFiles = [];
  function visit(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile() && entry.name.endsWith('.html')) htmlFiles.push(path);
    }
  }
  visit(root);

  for (const html of htmlFiles) {
    const text = readFileSync(html, 'utf8');
    for (const tag of text.matchAll(/<(script|link)\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi)) {
      const attrs = new Map();
      for (const attr of tag[0].matchAll(/\s([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>][^\s>]*))/g)) {
        attrs.set(attr[1].toLowerCase(), attr[2] ?? attr[3] ?? attr[4]);
      }
      const kind = tag[1].toLowerCase();
      if (kind === 'link' && !attrs.get('rel')?.toLowerCase().split(/\s+/).some(
        rel => rel === 'stylesheet' || rel === 'modulepreload'
      )) continue;
      const url = attrs.get(kind === 'script' ? 'src' : 'href');
      if (url === undefined || /^(?:https?:|\/\/|data:)/i.test(url)) continue;
      if (!url.startsWith(`${base}/`)) throw new Error(`${html}: asset outside base ${base}/: ${url}`);
      let name;
      try {
        name = decodeURIComponent(url.slice(base.length + 1).split(/[?#]/, 1)[0]);
      } catch {
        throw new Error(`${html}: invalid asset URL: ${url}`);
      }
      const path = resolve(root, name);
      const inside = candidate => {
        const rel = relative(root, candidate);
        return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
      };
      if (!inside(path)) throw new Error(`${html}: asset escapes dist: ${url}`);
      let actual;
      try {
        actual = realpathSync(path);
        if (!inside(actual) || !statSync(actual).isFile()) throw new Error('not a contained file');
      } catch {
        throw new Error(`${html}: asset missing or outside dist: ${url}`);
      }
      assets.push(url);
      if (url.startsWith(`${base}/_astro/`) && relative(root, actual).split(sep)[0] === '_astro') {
        hasGeneratedAsset = true;
      }
    }
  }
  if (!hasGeneratedAsset) {
    throw new Error(`No generated assets found under ${base}/_astro/`);
  }
  return assets;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const assets = verifyDocsDist(process.argv[2], process.argv[3]);
    console.log(`Verified ${assets.length} docs asset(s).`);
  } catch (error) {
    console.error(`Docs verification failed: ${error.message}`);
    process.exitCode = 1;
  }
}
