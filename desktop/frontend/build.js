// Copy the zero-dependency static UI into dist/ for Wails asset embedding.
const fs = require('fs');
const path = require('path');

const src = __dirname;
const dst = path.join(src, 'dist');
fs.mkdirSync(dst, { recursive: true });

for (const name of ['index.html', 'style.css', 'app.js']) {
  fs.copyFileSync(path.join(src, name), path.join(dst, name));
  console.log('copied ' + name);
}
