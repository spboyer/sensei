import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { verifyDocsDist } from './verify-docs-dist.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));

function fixture(html, files, callback) {
  const dir = mkdtempSync(join(root, '.verify-docs-dist-'));
  try {
    writeFileSync(join(dir, 'index.html'), html);
    for (const file of files) {
      const path = join(dir, file);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, 'asset');
    }
    callback(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('accepts existing generated stylesheet with favicon and external font', () => {
  fixture(`<link rel="icon" href="/sensei/favicon.svg">
    <link href="https://fonts.example/font.css" rel="stylesheet">
    <link href='/sensei/_astro/x.css?v=1#hash' rel='alternate stylesheet'>`, ['_astro/x.css'], dir => {
    assert.deepEqual(verifyDocsDist(dir, '/sensei'), ['/sensei/_astro/x.css?v=1#hash']);
  });
});

test('rejects a wrong base despite an existing asset and base-prefixed favicon', () => {
  fixture(`<link rel="icon" href="/sensei/favicon.svg">
    <link rel="stylesheet" href="/_astro/x.css">`, ['_astro/x.css'], dir => {
    assert.throws(() => verifyDocsDist(dir, '/sensei'), /outside base.*\/_astro\/x\.css/);
  });
});

test('rejects missing assets', () => {
  fixture('<link rel="stylesheet" href="/sensei/_astro/missing.css">', [], dir => {
    assert.throws(() => verifyDocsDist(dir, '/sensei'), /missing.*missing\.css/);
  });
});

test('rejects a site with no generated assets', () => {
  fixture('<link rel="icon" href="/sensei/favicon.svg">', ['favicon.svg'], dir => {
    assert.throws(() => verifyDocsDist(dir, '/sensei'), /No generated assets/);
  });
  fixture('<link rel="stylesheet" href="/sensei/_astro/../favicon.svg">', ['favicon.svg'], dir => {
    assert.throws(() => verifyDocsDist(dir, '/sensei'), /No generated assets/);
  });
});

test('accepts a generated script and rejects traversal', () => {
  fixture('<script src="/sensei/_astro/a.js"></script>', ['_astro/a.js'], dir => {
    assert.deepEqual(verifyDocsDist(dir, '/sensei'), ['/sensei/_astro/a.js']);
    writeFileSync(join(dir, 'index.html'), `<script src="/sensei/_astro/a.js"></script>
      <link rel="stylesheet" href="/sensei/../x.css">`);
    assert.throws(() => verifyDocsDist(dir, '/sensei'), /asset escapes dist.*\.\.\/x\.css/);
  });
});

test('checks every HTML page and modulepreloads', () => {
  fixture('<script src="/sensei/_astro/a.js"></script>', ['_astro/a.js', 'nested/page.html'], dir => {
    writeFileSync(join(dir, 'nested', 'page.html'), `<link href='/sensei/_astro/missing.js' rel='modulepreload'>`);
    assert.throws(() => verifyDocsDist(dir, '/sensei'), /missing.*missing\.js/);
  });
});

test('rejects unquoted src that is missing despite a valid generated stylesheet', () => {
  fixture(`<link rel="stylesheet" href="/sensei/_astro/x.css">
    <script src=/sensei/_astro/missing.js></script>`, ['_astro/x.css'], dir => {
    assert.throws(() => verifyDocsDist(dir, '/sensei'), /missing.*missing\.js/);
  });
});

test('rejects unquoted href outside base despite a valid generated stylesheet', () => {
  fixture(`<link rel="stylesheet" href="/sensei/_astro/x.css">
    <link rel="stylesheet" href=/_astro/x.css>`, ['_astro/x.css'], dir => {
    assert.throws(() => verifyDocsDist(dir, '/sensei'), /outside base.*\/_astro\/x\.css/);
  });
});

test('checks links with unquoted rel', () => {
  fixture(`<link rel="stylesheet" href="/sensei/_astro/x.css">
    <link rel=stylesheet href="/sensei/_astro/missing.css">`, ['_astro/x.css'], dir => {
    assert.throws(() => verifyDocsDist(dir, '/sensei'), /missing.*missing\.css/);
  });
});

test('accepts unquoted values with query strings containing = and adjacent slash', () => {
  fixture(`<link rel=stylesheet href=/sensei/_astro/x.css?v=1/>
    <script src=/sensei/_astro/a.js?v=2></script>`, ['_astro/x.css', '_astro/a.js'], dir => {
    assert.deepEqual(verifyDocsDist(dir, '/sensei'), ['/sensei/_astro/x.css?v=1/', '/sensei/_astro/a.js?v=2']);
  });
});
