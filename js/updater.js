/* CasaCompras - verificação e instalação de atualizações do APK */
const Updater = {
    VERSION: '2.2.0',
    INFO_URL: 'https://raw.githubusercontent.com/Modnar22/casacompras/main/version.json',
    available: null,
    plugin: null,

    init() {
        this.plugin = (window.Capacitor && window.Capacitor.registerPlugin)
            ? window.Capacitor.registerPlugin('ApkUpdater')
            : null;
        this.check();
    },

    compare(a, b) {
        const pa = String(a || '').replace(/^v/, '').split('.').map(Number);
        const pb = String(b || '').replace(/^v/, '').split('.').map(Number);
        for (let i = 0; i < 3; i++) {
            const d = (pa[i] || 0) - (pb[i] || 0);
            if (d) return d;
        }
        return 0;
    },

    async check() {
        try {
            const res = await fetch(this.INFO_URL + '?t=' + Date.now(), { cache: 'no-store' });
            if (!res.ok) return;
            const info = await res.json();
            if (this.compare(info.version, this.VERSION) <= 0) return;
            if (sessionStorage.getItem('casacompras.update.dismissed') === info.version) return;
            this.available = info;
            this.show(info);
        } catch (e) {
            // Sem rede / arquivo indisponível: segue sem avisar
        }
    },

    formatSize(bytes) {
        if (!bytes) return '';
        if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' KB';
        return (bytes / 1024 / 1024).toFixed(1).replace('.', ',') + ' MB';
    },

    show(info) {
        const banner = document.getElementById('updateBanner');
        document.getElementById('updateTitle').textContent = `Versão ${info.version} disponível`;
        const size = info.size ? ` · ${this.formatSize(Number(info.size))}` : '';
        document.getElementById('updateMeta').textContent = (info.notes || 'Atualização disponível') + size;
        document.getElementById('updateDownloadBtn').innerHTML =
            `<i class="fas fa-${this.plugin ? 'download' : 'arrow-up-right-from-square'}"></i> ${this.plugin ? 'Baixar e atualizar' : 'Ver download'}`;
        banner.classList.add('show');
        banner.setAttribute('aria-hidden', 'false');
    },

    dismiss() {
        const banner = document.getElementById('updateBanner');
        banner.classList.remove('show');
        banner.setAttribute('aria-hidden', 'true');
        if (this.available) sessionStorage.setItem('casacompras.update.dismissed', this.available.version);
    },

    async download() {
        const info = this.available;
        if (!info) return;
        if (!this.plugin) {
            window.open(info.apkUrl, '_blank', 'noopener,noreferrer');
            return;
        }
        const btn = document.getElementById('updateDownloadBtn');
        btn.disabled = true;
        btn.textContent = 'Baixando...';
        const progress = document.getElementById('updateProgress');
        const fill = document.getElementById('updateProgressFill');
        const text = document.getElementById('updateProgressText');
        progress.style.display = 'flex';

        this.plugin.addListener('downloadProgress', data => {
            const pct = Number(data.percent) >= 0 ? Number(data.percent) : 0;
            fill.style.width = pct + '%';
            text.textContent = `${pct}% · ${this.formatSize(Number(data.downloaded) || 0)} / ${this.formatSize(Number(data.total) || 0)}`;
        });

        try {
            const result = await this.plugin.download({
                url: info.apkUrl,
                fileName: 'casacompras-update.apk'
            });
            text.textContent = 'Download concluído. Instalando...';
            await this.plugin.install({ path: result.path });
            btn.textContent = 'Instalado';
        } catch (e) {
            btn.disabled = false;
            btn.textContent = 'Tentar novamente';
            text.textContent = 'Falha no download: ' + (e.message || 'erro desconhecido');
        }
    }
};

document.addEventListener('DOMContentLoaded', () => Updater.init());
