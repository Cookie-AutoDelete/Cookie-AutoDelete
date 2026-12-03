/**
 * Copyright (c) 2017-2025 Kenny Do and CAD Team (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/graphs/contributors)
 * Licensed under MIT (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/blob/3.X.X-Branch/LICENSE)
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');

const walk = (dir: string): string[] =>
  fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)],
    );

describe('extension assets', () => {
  it('should have every icons/*.png file that the source refers to', () => {
    const referenced = new Set<string>();
    for (const file of walk(path.join(ROOT, 'src'))) {
      if (!/\.(ts|tsx)$/.test(file)) continue;
      const text = fs.readFileSync(file, 'utf8');
      for (const m of text.matchAll(/icons\/(icon_[A-Za-z0-9_]+\.png)/g)) {
        referenced.add(m[1]);
      }
      // setIcon builds names from a template: icon_48${...}.png
      for (const m of text.matchAll(/icons\/(icon_\d+)\$\{[^}]*\}\.png/g)) {
        referenced.add(`${m[1]}.png`);
        referenced.add(`${m[1]}_greyscale.png`);
      }
    }
    expect(referenced.size).toBeGreaterThan(0);
    const missing = [...referenced].filter(
      (name) => !fs.existsSync(path.join(ROOT, 'extension', 'icons', name)),
    );
    expect(missing).toEqual([]);
  });

  it('should only use locale keys that exist in the English messages', () => {
    const messages = JSON.parse(
      fs.readFileSync(
        path.join(ROOT, 'extension', '_locales', 'en', 'messages.json'),
        'utf8',
      ),
    );
    const missing = new Set<string>();
    for (const file of walk(path.join(ROOT, 'src'))) {
      if (!/\.(ts|tsx)$/.test(file)) continue;
      const text = fs.readFileSync(file, 'utf8');
      for (const m of text.matchAll(/getMessage\(\s*'([A-Za-z0-9_]+)'/g)) {
        if (!(m[1] in messages)) missing.add(m[1]);
      }
    }
    expect([...missing]).toEqual([]);
  });
});
