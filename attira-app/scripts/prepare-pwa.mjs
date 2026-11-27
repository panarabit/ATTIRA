import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
const source = 'dist/sw.js';
const files = (await readdir('dist/assets'))
  .filter(
    (file) =>
      (/\.(css|js|woff2)$/.test(file) || /^mannequin-cc0-.+\.bin$/.test(file)) &&
      !/^(photoWorker|photoOnPage|photoProcessing|heic-converter)-/.test(file),
  )
  .sort();
const version = createHash('sha256')
  .update(JSON.stringify(files))
  .update(await readFile(source))
  .digest('hex')
  .slice(0, 12);
const worker = await readFile(source, 'utf8');
await writeFile(
  source,
  worker
    .replace('attira-shell-v1', 'attira-shell-' + version)
    .replace(
      'const shell = [',
      'const shell = [' + files.map((x) => JSON.stringify('/assets/' + x)).join(',') + ',',
    ),
);
