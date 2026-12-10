/* 生成单文件版 dist/index.html：内联 CSS、JS、中文城市索引，便于直接上传 GitHub Pages */
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
const app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
const cn = fs.readFileSync(path.join(ROOT, 'data', 'cn-cities.js'), 'utf8');

let out = html
  .replace(/<link rel="stylesheet" href="styles\.css[^"]*">/, '<style>\n' + css + '\n</style>')
  .replace('  <script src="data/cn-cities.js"></script>', '  <script>\n' + cn + '\n</script>')
  .replace(/<script src="app\.js[^"]*"><\/script>/, '<script>\n' + app + '\n</script>');

fs.mkdirSync(path.join(ROOT, 'dist'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'dist', 'index.html'), out);
console.log('standalone dist/index.html:', (out.length / 1024).toFixed(1) + 'KB');
