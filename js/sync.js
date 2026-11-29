/* ========================================
   CasaCompras - sincronização de quadro (3 dispositivos)
   Local-first: o localStorage é a fonte de verdade.
   Toda mudança local passa por Sync.notifyLocalChange().
   ======================================== */

class LocalOnlyAdapter {
    constructor() { this.name = 'local'; }
    init() {}
    connect() { return Promise.resolve(false); }
    disconnect() {}
    onLocalChange() {}
    config() { return null; }
    status() {
        return { mode: 'local', label: 'Apenas neste dispositivo', connected: false };
    }
}

class RemoteAdapter {
    constructor(config) {
        this.url = String(config.url || '').replace(/\/+$/, '');
        this.code = String(config.code || '').toUpperCase();
        this.token = config.token;
        this.revision = Number(config.revision) || 0;
        this.timer = null;
        this.debounce = null;
        this.pending = null;
        this.connected = false;
    }

    init(sync) { this.sync = sync; }

    config() {
        return { url: this.url, code: this.code, token: this.token, revision: this.revision };
    }

    async request(path, options = {}) {
        const sep = path.includes('?') ? '&' : '?';
        const url = `${this.url}${path}${sep}code=${encodeURIComponent(this.code)}&token=${encodeURIComponent(this.token)}`;
        return fetch(url, {
            method: options.method || 'GET',
            headers: options.body ? { 'Content-Type': 'application/json' } : {},
            body: options.body ? JSON.stringify(options.body) : undefined
        });
    }

    async connect() {
        await this.pull();
        this.timer = setInterval(() => this.pull(), 3000);
    }

    disconnect() {
        clearInterval(this.timer);
        clearTimeout(this.debounce);
        clearTimeout(this.retryTimer);
        this.timer = null;
        this.pending = null;
    }

    async pull() {
        try {
            const res = await this.request('/api/state');
            if (!res.ok) throw new Error('Falha ao consultar o quadro');
            const data = await res.json();
            const wasOffline = !this.connected;
            this.connected = true;
            if (Number(data.revision) > this.revision) {
                this.revision = Number(data.revision);
                this.sync.saveConfig(this.config());
                this.sync.applyRemoteState(data.state);
            }
            // Voltou à rede: envia o que ficou pendente enquanto estava fora
            if (wasOffline && this.pending) {
                clearTimeout(this.retryTimer);
                this.push();
            }
        } catch (e) {
            this.connected = false;
        }
        this.sync.refreshStatus();
    }

    onLocalChange(state) {
        clearTimeout(this.debounce);
        this.pending = state;
        this.debounce = setTimeout(() => this.push(), 600);
    }

    async push() {
        const state = this.pending;
        if (!state) return;
        try {
            const res = await this.request('/api/state', {
                method: 'POST',
                body: { state, baseRevision: this.revision }
            });
            if (res.status === 409) {
                const data = await res.json();
                this.revision = Number(data.revision);
                this.sync.saveConfig(this.config());
                this.sync.applyRemoteState(data.state);
                // tenta reenviar nossa versão sobre a mais recente
                this.pending = data.state;
                return;
            }
            if (!res.ok) throw new Error('Falha ao enviar alterações');
            const data = await res.json();
            this.revision = Number(data.revision);
            this.sync.saveConfig(this.config());
            if (this.pending === state) this.pending = null;
            this.connected = true;
            clearTimeout(this.retryTimer);
        } catch (e) {
            this.connected = false;
            clearTimeout(this.retryTimer);
            this.retryTimer = setTimeout(() => this.push(), 5000);
        }
        this.sync.refreshStatus();
    }

    status() {
        const pending = this.pending ? ' · alterações pendentes' : '';
        return {
            mode: 'remote',
            label: this.connected
                ? `Quadro ${this.code} conectado${pending}`
                : `Quadro ${this.code} offline${pending}`,
            connected: this.connected,
            pending: !!this.pending
        };
    }
}

const Sync = {
    CONFIG_KEY: 'casacompras.sync',
    adapter: null,
    onRemoteState: null,

    init() {
        const cfg = this.loadConfig();
        if (cfg?.url && cfg?.code && cfg?.token) {
            const adapter = new RemoteAdapter(cfg);
            this.use(adapter);
            adapter.connect();
        } else {
            this.use(new LocalOnlyAdapter());
        }
        this.refreshStatus();
    },

    loadConfig() {
        try {
            return JSON.parse(localStorage.getItem(this.CONFIG_KEY) || 'null');
        } catch (e) {
            return null;
        }
    },

    saveConfig(config) {
        localStorage.setItem(this.CONFIG_KEY, JSON.stringify(config));
    },

    clearConfig() {
        localStorage.removeItem(this.CONFIG_KEY);
    },

    use(adapter) {
        this.adapter?.disconnect?.();
        this.adapter = adapter;
        adapter.init?.(this);
        this.refreshStatus();
    },

    async createRemote(url, password, state) {
        const res = await fetch(String(url).replace(/\/+$/, '') + '/api/boards', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ password })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Não foi possível criar o quadro');
        const config = { url, code: data.code, token: data.token, revision: 0 };
        this.saveConfig(config);
        const adapter = new RemoteAdapter(config);
        this.use(adapter);
        await adapter.connect();
        // Quem cria o quadro já envia seus dados atuais para o servidor
        if (state) adapter.onLocalChange(state);
        return data.code;
    },

    async joinRemote(url, code, password) {
        const res = await fetch(String(url).replace(/\/+$/, '') + '/api/boards/join', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code, password })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Não foi possível entrar no quadro');
        const config = { url, code: data.code, token: data.token, revision: 0 };
        this.saveConfig(config);
        const adapter = new RemoteAdapter(config);
        this.use(adapter);
        await adapter.connect();
        return data.code;
    },

    /** Cria um convite e devolve o id para montar o link */
    async createInvite(url, name) {
        const cfg = this.loadConfig();
        if (!cfg?.code || !cfg?.token) throw new Error('Você precisa estar conectado a um quadro.');
        const res = await fetch(`${String(url).replace(/\/+$/, '')}/api/invites?code=${encodeURIComponent(cfg.code)}&token=${encodeURIComponent(cfg.token)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: name || 'Alguém' })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Não foi possível criar o convite');
        return data.id;
    },

    async fetchInvite(url, id) {
        const res = await fetch(`${String(url).replace(/\/+$/, '')}/api/invites/${encodeURIComponent(id)}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Convite inválido');
        return data;
    },

    async respondInvite(url, id, action) {
        const res = await fetch(`${String(url).replace(/\/+$/, '')}/api/invites/${encodeURIComponent(id)}/${action}`, {
            method: 'POST'
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Não foi possível responder ao convite');
        return data;
    },

    /** Entra no quadro usando o token gerado pelo aceite do convite */
    joinWithToken(url, code, token) {
        const config = { url, code, token, revision: 0 };
        this.saveConfig(config);
        const adapter = new RemoteAdapter(config);
        this.use(adapter);
        adapter.connect();
        return code;
    },

    disconnect() {
        this.adapter?.disconnect?.();
        this.clearConfig();
        this.use(new LocalOnlyAdapter());
    },

    notifyLocalChange(state, reason = 'update') {
        this.adapter?.onLocalChange?.(JSON.parse(JSON.stringify(state)), reason);
    },

    applyRemoteState(state) {
        if (typeof this.onRemoteState === 'function') this.onRemoteState(state);
    },

    getStatus() {
        return this.adapter?.status?.() || {
            mode: 'local', label: 'Apenas neste dispositivo', connected: false
        };
    },

    refreshStatus() {
        const status = this.getStatus();
        const label = document.getElementById('syncStatusLabel');
        const hint = document.getElementById('syncStatusHint');
        const dot = document.querySelector('.sync-dot');
        const localActions = document.getElementById('syncLocalActions');
        const remoteActions = document.getElementById('syncRemoteActions');
        const codeBox = document.getElementById('syncCodeBox');

        if (label) label.textContent = status.label;
        if (dot) dot.style.background = status.connected ? 'var(--green)' : 'var(--amber)';
        if (localActions) localActions.style.display = status.mode === 'local' ? 'flex' : 'none';
        if (remoteActions) remoteActions.style.display = status.mode === 'remote' ? 'flex' : 'none';
        if (codeBox) {
            codeBox.style.display = status.mode === 'remote' ? 'block' : 'none';
            codeBox.textContent = status.mode === 'remote'
                ? `Código do quadro: ${this.loadConfig()?.code || ''}`
                : '';
        }
        if (hint) {
            hint.textContent = status.mode === 'remote'
                ? (status.connected
                    ? 'Sincronizando na rede local. Máximo de 3 dispositivos no quadro.'
                    : 'Sem conexão com o servidor local. Use o app normalmente: ao voltar à rede, as alterações pendentes são enviadas.')
                : 'Crie um quadro no servidor da rede local e compartilhe o convite com outra pessoa.';
        }
        return status;
    }
};
