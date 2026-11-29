/* CasaCompras - camada de persistência (localStorage) */
const Storage = {
    KEY: 'casacompras.v1',

    DEFAULTS: {
        products: [],
        deals: [],
        categories: ['Cozinha', 'Sala', 'Quarto', 'Banheiro', 'Escritório', 'Outros'],
        budget: 0,
        theme: 'light',
        compact: false,
        sidebarCollapsed: false,
        profileName: 'Eu'
    },

    load() {
        try {
            const raw = localStorage.getItem(this.KEY);
            if (!raw) return this.fresh();
            const parsed = JSON.parse(raw);
            return {
                products: (Array.isArray(parsed.products) ? parsed.products : []).map(p => this.normalizeProduct(p)),
                deals: (Array.isArray(parsed.deals) ? parsed.deals : []).map(d => this.normalizeDeal(d)),
                categories: Array.isArray(parsed.categories) ? parsed.categories : [...this.DEFAULTS.categories],
                budget: Number(parsed.budget) || 0,
                theme: parsed.theme === 'dark' ? 'dark' : 'light',
                compact: !!parsed.compact,
                sidebarCollapsed: !!parsed.sidebarCollapsed,
                profileName: String(parsed.profileName || 'Eu')
            };
        } catch (e) {
            console.warn('Não foi possível carregar os dados:', e);
            return this.fresh();
        }
    },

    normalizeProduct(p) {
        // Migração: antigamente só existia o campo booleano "bought"
        const status = p.status || (p.bought ? 'paid' : 'pending');
        const count = Math.min(60, Math.max(2, Number(p.installments?.count) || 2));
        return {
            id: p.id || ('p_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)),
            name: String(p.name || 'Produto'),
            category: String(p.category || ''),
            price: Number(p.price) || 0,
            qty: Number(p.qty) || 1,
            link: String(p.link || ''),
            photo: String(p.photo || ''),
            notes: String(p.notes || ''),
            priority: ['low', 'medium', 'high'].includes(p.priority) ? p.priority : 'medium',
            createdAt: Number(p.createdAt) || Date.now(),
            status: ['pending', 'bought', 'paid'].includes(status) ? status : 'pending',
            purchaseDate: p.purchaseDate || (p.bought ? (p.createdAt || Date.now()) : null),
            installments: {
                enabled: !!p.installments?.enabled,
                count,
                paid: Array.isArray(p.installments?.paid)
                    ? p.installments.paid.filter(i => Number.isInteger(i) && i >= 1 && i <= count)
                    : []
            },
            currentPrice: p.currentPrice == null || p.currentPrice === '' ? null : Number(p.currentPrice)
        };
    },

    normalizeDeal(d) {
        return {
            id: d.id || ('d_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)),
            name: String(d.name || 'Pechincha'),
            price: Number(d.price) || 0,
            store: String(d.store || ''),
            link: String(d.link || ''),
            photo: String(d.photo || ''),
            notes: String(d.notes || ''),
            createdAt: Number(d.createdAt) || Date.now(),
            converted: !!d.converted
        };
    },

    save(data) {
        localStorage.setItem(this.KEY, JSON.stringify(data));
    },

    fresh() {
        return {
            products: [],
            deals: [],
            categories: [...this.DEFAULTS.categories],
            budget: 0,
            theme: 'light',
            compact: false,
            sidebarCollapsed: false
        };
    }
};
