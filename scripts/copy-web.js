/* Copia apenas os arquivos web necessários para www/ (usado pelo Capacitor) */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const targets = [path.join(root, 'www'), path.join(root, 'docs')];

const files = [
    'index.html',
    'manifest.webmanifest',
    'sw.js',
    'version.json',
    'css/styles.css',
    'js/storage.js',
    'js/sync.js',
    'js/updater.js',
    'js/app.js',
    'assets/icon-192.png',
    'assets/icon-512.png'
];

for (const out of targets) {
    fs.rmSync(out, { recursive: true, force: true });
    for (const file of files) {
        const src = path.join(root, file);
        const dest = path.join(out, file);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.copyFileSync(src, dest);
    }
    console.log(path.basename(out) + '/ (' + files.length + ' arquivos)');
}
