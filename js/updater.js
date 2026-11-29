/* CasaCompras - verificação e instalação de atualizações do APK */
const Updater = {
    VERSION: '2.4.1',
    INFO_URL: 'https://raw.githubusercontent.com/Modnar22/casacompras/main/version.json',
    available: null,
    latest: null,
    plugin: null,
    completed: false,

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

    async check(force = false) {
        try {
            const res = await fetch(this.INFO_URL + '?t=' + Date.now(), { cache: 'no-store' });
            if (!res.ok) return null;
            const info = await res.json();
            this.latest = info;
            if (App && typeof App.renderSettings === 'function') App.renderSettings();
            if (this.compare(info.version, this.VERSION) <= 0) return null;
            if (!force && localStorage.getItem('casacompras.update.dismissed') === info.version) return null;
            this.available = info;
            this.show(info);
            return info;
        } catch (e) {
            return null;
        }
    },

    async checkNow() {
        const info = await this.check(true);
        return info;
    },

    formatSize(bytes) {
        if (!bytes) return '';
        if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' KB';
        return (bytes / 1024 / 1024).toFixed(1).replace('.', ',') + ' MB';
    },

    show(info) {
        const banner = document.getElementById('updateBanner');
        document.getElementById('updateTitle').textContent =
            `Versão ${info.version} disponível (você está na ${this.VERSION})`;
        const size = info.size ? ` · ${this.formatSize(Number(info.size))}` : '';
        document.getElementById('updateMeta').textContent = (info.notes || 'Atualização disponível') + size;
        document.getElementById('updateDownloadBtn').innerHTML =
            `<i class="fas fa-${this.plugin ? 'download' : 'arrow-up-right-from-square'}"></i> ${this.plugin ? 'Baixar atualização' : 'Ver download'}`;
        banner.classList.add('show');
        banner.setAttribute('aria-hidden', 'false');
    },

    dismiss() {
        const banner = document.getElementById('updateBanner');
        banner.classList.remove('show');
        banner.setAttribute('aria-hidden', 'true');
        if (this.available) localStorage.setItem('casacompras.update.dismissed', this.available.version);
    },

    async download() {
        const info = this.available;
        if (!info) return;
        if (!this.plugin) {
            window.open(info.apkUrl, '_blank', 'noopener,noreferrer');
            return;
        }
        if (this.completed) {
            await this.plugin.openDownloads();
            return;
        }

        const btn = document.getElementById('updateDownloadBtn');
        btn.disabled = true;
        btn.textContent = 'Baixando...';
        const progress = document.getElementById('updateProgress');
        const fill = document.getElementById('updateProgressFill');
        const text = document.getElementById('updateProgressText');
        progress.style.display = 'flex';

        try {
            const result = await this.plugin.download({
                url: info.apkUrl,
                fileName: 'CasaCompras-atualizacao.apk'
            });
            const id = result.id;
            const timer = setInterval(async () => {
                try {
                    const p = await this.plugin.progress({ id });
                    const pct = Number(p.percent) || 0;
                    fill.style.width = pct + '%';
                    text.textContent = `${pct}% · ${this.formatSize(Number(p.downloaded))} / ${this.formatSize(Number(p.total))}`;
                    if (p.status === 'success') {
                        clearInterval(timer);
                        this.completed = true;
                        btn.disabled = false;
                        btn.innerHTML = '<i class="fas fa-folder-open"></i> Abrir downloads';
                        text.textContent = 'Baixado! Toque na notificação do Android para instalar.';
                    } else if (p.status === 'failed') {
                        clearInterval(timer);
                        btn.disabled = false;
                        btn.textContent = 'Tentar novamente';
                        text.textContent = 'Falha no download. Verifique a conexão.';
                    }
                } catch (e) { /* tenta de novo no próximo tick */ }
            }, 700);
        } catch (e) {
            btn.disabled = false;
            btn.textContent = 'Tentar novamente';
            text.textContent = 'Falha no download: ' + (e.message || 'erro desconhecido');
        }
    }
};

document.addEventListener('DOMContentLoaded', () => Updater.init());
