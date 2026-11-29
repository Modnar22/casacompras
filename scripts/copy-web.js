/* Copia apenas os arquivos web necessários para www/ (usado pelo Capacitor) */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const out = path.join(root, 'www');

const files = [
    'index.html',
    'manifest.webmanifest',
    'sw.js',
    'css/styles.css',
    'js/storage.js',
    'js/sync.js',
    'js/app.js',
    'assets/icon-192.png',
    'assets/icon-512.png'
];

fs.rmSync(out, { recursive: true, force: true });
for (const file of files) {
    const src = path.join(root, file);
    const dest = path.join(out, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
    console.log('www/' + file);
}
