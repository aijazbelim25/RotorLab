'use strict';
const fs = require('node:fs'),
  path = require('node:path');
const dir = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(dir, p), 'utf8');
function build() {
  const lib = JSON.parse(read('data/library.json')),
    bench = JSON.parse(read('data/benchmark.json'));
  if (
    !Array.isArray(bench.rows) ||
    bench.rows.length !== lib.records.length ||
    lib.records.some((r) => !bench.rows.some((x) => x.id === r.id))
  )
    throw Error('Benchmark and recording library disagree');
  const payload = JSON.stringify({ records: lib.records, bench }).replace(
    /</g,
    '\\u003c',
  );
  const logic = [
    'web/vendor/anime.umd.min.js',
    'src/signal.js',
    'src/model.js',
    'src/importer.js',
    'web/plot.js',
    'web/motion.js',
    'web/commands.js',
    'web/app.js',
  ]
    .map(read)
    .join('\n;\n');
  const font = (name) =>
    fs.readFileSync(path.join(dir, 'web/fonts', name)).toString('base64');
  const fonts = `@font-face{font-family:'Manrope';font-style:normal;font-weight:400 800;font-display:swap;src:url(data:font/woff2;base64,${font('manrope-latin.woff2')}) format('woff2');}\n@font-face{font-family:'IBM Plex Mono';font-style:normal;font-weight:400;font-display:swap;src:url(data:font/woff2;base64,${font('ibm-plex-mono-latin.woff2')}) format('woff2');}`;
  const notices = [
    ['anime.js 4.5.0', 'web/vendor/ANIME-LICENSE.md'],
    [
      'Motion Primitives — adapted interaction pattern',
      'web/vendor/MOTION-PRIMITIVES-LICENSE.txt',
    ],
    [
      'Kokonut UI — adapted slide-text interaction',
      'web/vendor/KOKONUT-LICENSE.txt',
    ],
    ['Manrope', 'web/fonts/MANROPE-OFL.txt'],
    ['IBM Plex Mono', 'web/fonts/IBM-PLEX-OFL.txt'],
  ]
    .map(([name, file]) => name + '\n\n' + read(file).trim())
    .join('\n\n────────────────────────────────\n\n')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const body = read('web/shell.html')
    .replace('/*__FONTS__*/', () => fonts)
    .replace('/*__STYLE__*/', () => read('web/style.css'))
    .replace('__PAYLOAD__', () => payload)
    .replace('__NOTICES__', () => notices)
    .replace('/*__CODE__*/', () => logic);
  fs.writeFileSync(path.join(dir, 'index.html'), body);
  console.log(
    `Built offline index.html (${Buffer.byteLength(body).toLocaleString('en-US')} bytes).`,
  );
}
if (require.main === module) build();
module.exports = { build };
