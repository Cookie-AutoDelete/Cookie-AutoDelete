/**
 * Copyright (c) 2017-2025 Kenny Do and CAD Team (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/graphs/contributors)
 * Licensed under MIT (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/blob/3.X.X-Branch/LICENSE)
 *
 * Builds the extension for Chrome and Firefox.
 *
 *   node tools/build.mjs             production build  -> dist/chrome, dist/firefox
 *   node tools/build.mjs --watch     development build (unminified, sourcemaps, rebuilds on change)
 *   node tools/build.mjs --zip       also writes builds/*.zip and builds/*.xpi
 *   node tools/build.mjs --analyze   prints a bundle size breakdown
 *
 * Release tags: when GITHUB_REF is a vX.Y.Z tag it must equal package.json's version.
 */
import { createWriteStream } from 'node:fs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ZipArchive } from 'archiver';
import { analyzeMetafile, build, context } from 'esbuild';
import { PurgeCSS } from 'purgecss';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXT = path.join(ROOT, 'extension');
const SRC = path.join(ROOT, 'src');
const DIST = path.join(ROOT, 'dist');
const BUILDS = path.join(ROOT, 'builds');
const OUT = {
  chrome: path.join(DIST, 'chrome'),
  firefox: path.join(DIST, 'firefox'),
};
const BUNDLES = path.join(OUT.chrome, 'bundles');

const args = new Set(process.argv.slice(2));
const WATCH = args.has('--watch');
const ZIP = args.has('--zip');
const ANALYZE = args.has('--analyze');
const PROD = !WATCH;

const pkg = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'),
);
const GECKO_ID = 'CookieAutoDelete@kennydo.com';

const BANNER = `/*!
 * Cookie AutoDelete - Copyright (c) 2017-2025 Kenny Do and CAD Team
 * (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/graphs/contributors)
 * Licensed under MIT (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/blob/3.X.X-Branch/LICENSE)
 */`;

// Classes that are only ever added at runtime or built from template strings.
const CSS_SAFELIST = ['show', 'collapse', 'collapsing', 'active', 'disabled'];

const log = (msg) => console.log(`[build] ${msg}`);
const fail = (msg) => {
  console.error(`[build] ERROR: ${msg}`);
  process.exit(1);
};

// ---------------------------------------------------------------- versioning
const releaseTag = (process.env.GITHUB_REF || '').replace(/^refs\/tags\//, '');
const tagMatch = /^v?(\d+\.\d+\.\d+)(-[\w.]+)?$/.exec(releaseTag);
if (tagMatch && !tagMatch[2] && tagMatch[1] !== pkg.version) {
  fail(
    `git tag ${releaseTag} does not match package.json version ${pkg.version}`,
  );
}
const pad = (n) => String(n).padStart(2, '0');
const now = new Date();
const devLabel = `Dev_${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
const sha = process.env.GITSHA ? `_${process.env.GITSHA.slice(0, 7)}` : '';
const buildLabel = `${tagMatch ? releaseTag : devLabel}${sha}`;

// ------------------------------------------------------------------ manifest
const manifestFor = (browserName) => {
  const m = JSON.parse(
    fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8'),
  );
  m.version = pkg.version;
  if (browserName === 'chrome') {
    m.minimum_chrome_version = '130';
    m.background = { service_worker: 'bundles/background.js' };
  } else {
    m.background = { scripts: ['bundles/background.js'] };
    m.permissions = [...m.permissions, 'contextualIdentities'];
    m.browser_specific_settings = {
      gecko: {
        id: GECKO_ID,
        strict_min_version: '140.0',
        data_collection_permissions: { required: ['none'] },
      },
      gecko_android: { strict_min_version: '140.0' },
    };
  }
  return JSON.stringify(m, null, 2) + '\n';
};

// -------------------------------------------------------------- static files
const EXCLUDED_TOP_LEVEL = new Set(['manifest.json', 'bundles']);

const prepareStatic = () => {
  fs.rmSync(DIST, { recursive: true, force: true });
  for (const [name, dir] of Object.entries(OUT)) {
    fs.mkdirSync(dir, { recursive: true });
    for (const entry of fs.readdirSync(EXT)) {
      if (EXCLUDED_TOP_LEVEL.has(entry)) continue;
      fs.cpSync(path.join(EXT, entry), path.join(dir, entry), {
        recursive: true,
      });
    }
    fs.writeFileSync(path.join(dir, 'manifest.json'), manifestFor(name));
  }
};

const mirrorBundles = () => {
  fs.rmSync(path.join(OUT.firefox, 'bundles'), {
    recursive: true,
    force: true,
  });
  fs.cpSync(BUNDLES, path.join(OUT.firefox, 'bundles'), { recursive: true });
};

// ------------------------------------------------------------------- esbuild
const common = {
  absWorkingDir: ROOT,
  bundle: true,
  charset: 'utf8',
  define: {
    'process.env.NODE_ENV': JSON.stringify(PROD ? 'production' : 'development'),
  },
  inject: [path.join(SRC, 'browser-shim.ts')],
  legalComments: 'eof',
  logLevel: 'info',
  metafile: true,
  minify: PROD,
  banner: { js: BANNER, css: BANNER },
  platform: 'browser',
  sourcemap: PROD ? false : 'linked',
  target: ['chrome130', 'firefox140'],
};

const backgroundOptions = {
  ...common,
  entryPoints: { background: path.join(SRC, 'background.ts') },
  format: 'iife',
  outdir: BUNDLES,
};

const stylesEntry = path.join(SRC, 'ui', 'styles.css');
const uiOptions = {
  ...common,
  chunkNames: 'chunks/[name]-[hash]',
  entryPoints: {
    popup: path.join(SRC, 'ui', 'popup', 'index.tsx'),
    settings: path.join(SRC, 'ui', 'settings', 'index.tsx'),
    ...(fs.existsSync(stylesEntry) ? { ui: stylesEntry } : {}),
  },
  format: 'esm',
  loader: { '.png': 'dataurl' },
  outdir: BUNDLES,
  splitting: true,
};

// The background must stay free of UI code: it is a service worker without a DOM.
const FORBIDDEN_IN_BACKGROUND =
  /(^|\/)(node_modules\/(react|react-dom|react-redux|@fortawesome|bootstrap)\/|src\/ui\/)/;
const assertBackgroundIsLean = (metafile) => {
  const offenders = Object.keys(metafile.inputs).filter((i) =>
    FORBIDDEN_IN_BACKGROUND.test(i.replaceAll('\\', '/')),
  );
  if (offenders.length) {
    fail(
      `background bundle pulls in UI code:\n  ${offenders.slice(0, 10).join('\n  ')}`,
    );
  }
};

const purgeCss = async () => {
  const cssFile = path.join(BUNDLES, 'ui.css');
  if (!fs.existsSync(cssFile)) return;
  const before = fs.statSync(cssFile).size;
  const [result] = await new PurgeCSS().purge({
    // Globs need forward slashes, also on Windows.
    content: [`${SRC}/**/*.{ts,tsx}`, `${EXT}/**/*.html`].map((g) =>
      g.replaceAll('\\', '/'),
    ),
    css: [{ raw: fs.readFileSync(cssFile, 'utf8') }],
    safelist: { standard: CSS_SAFELIST },
    variables: true,
  });
  fs.writeFileSync(cssFile, result.css);
  log(
    `ui.css purged: ${(before / 1024).toFixed(1)} KiB -> ${(result.css.length / 1024).toFixed(1)} KiB`,
  );
};

const sync = {
  name: 'cad-sync',
  setup(b) {
    b.onEnd(async (result) => {
      if (result.errors.length) return;
      if (
        PROD &&
        result.metafile?.outputs &&
        Object.keys(result.metafile.outputs).some((o) => o.endsWith('ui.css'))
      ) {
        await purgeCss();
      }
      mirrorBundles();
    });
  },
};

const report = async (name, metafile) => {
  if (ANALYZE)
    console.log(`\n--- ${name} ---\n` + (await analyzeMetafile(metafile)));
};

// ---------------------------------------------------------------------- zips
const zipDir = (dir, file) =>
  new Promise((resolve, reject) => {
    const output = createWriteStream(file);
    const archive = new ZipArchive({ zlib: { level: 9 } });
    output.on('close', resolve);
    archive.on('error', reject);
    archive.pipe(output);
    archive.directory(dir, false, (entry) =>
      entry.name.endsWith('.map') ? false : entry,
    );
    archive.finalize();
  });

const makeZips = async () => {
  fs.mkdirSync(BUILDS, { recursive: true });
  const base = path.join(BUILDS, `Cookie-AutoDelete_${buildLabel}`);
  await zipDir(OUT.chrome, `${base}_Chrome.zip`);
  await zipDir(OUT.firefox, `${base}_Firefox.zip`);
  fs.copyFileSync(`${base}_Firefox.zip`, `${base}_Firefox.xpi`);
  log(
    `wrote ${path.relative(ROOT, base)}_{Chrome.zip,Firefox.zip,Firefox.xpi}`,
  );
};

// ---------------------------------------------------------------------- main
const main = async () => {
  prepareStatic();

  if (WATCH) {
    const plugins = [sync];
    const bg = await context({ ...backgroundOptions, plugins });
    const ui = await context({ ...uiOptions, plugins });
    await Promise.all([bg.watch(), ui.watch()]);
    log(
      'watching for changes (static files and manifest are copied once at start)...',
    );
    return;
  }

  const bg = await build({ ...backgroundOptions, plugins: [sync] });
  assertBackgroundIsLean(bg.metafile);
  const ui = await build({ ...uiOptions, plugins: [sync] });
  await report('background', bg.metafile);
  await report('popup + settings', ui.metafile);

  if (ZIP) await makeZips();
  log(`done (${buildLabel}) -> ${path.relative(ROOT, DIST)}/{chrome,firefox}`);
};

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
