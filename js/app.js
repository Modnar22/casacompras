/* ========================================
   CasaCompras - lógica principal
   ======================================== */
const App = {
    state: Storage.load(),
    editingId: null,
    editingDealId: null,
    photoValue: '',
    dealPhotoValue: '',
    modalPaidInstallments: [],
    confirmCallback: null,
    currentSection: 'dashboard',

    /* ---------- Init ---------- */
    init() {
        this.applyTheme();
        this.applyCompact();
        this.applySidebar();
        Sync.init();
        Sync.onRemoteState = state => this.applyRemoteState(state);
        if (/[?&](invite|id)=/.test(window.location.search)) this.handleInviteUrl(window.location.href);
        if (window.Capacitor?.registerPlugin) {
            const app = window.Capacitor.registerPlugin('App');
            app?.addListener?.('appUrlOpen', data => this.handleInviteUrl(data.url));
        }
        this.bindEvents();
        this.renderAll();
        Sync.refreshStatus();
    },

    persist(notify = true) {
        try {
            Storage.save(this.state);
            if (notify) Sync.notifyLocalChange(this.state);
            return true;
        } catch (e) {
            this.toast('Não foi possível salvar. Fotos grandes podem exceder o espaço disponível.');
            return false;
        }
    },

    applyRemoteState(state) {
        if (!state || !Array.isArray(state.products)) return;
        this.state.products = state.products.map(p => Storage.normalizeProduct(p));
        this.state.deals = (Array.isArray(state.deals) ? state.deals : []).map(d => Storage.normalizeDeal(d));
        if (Array.isArray(state.categories)) this.state.categories = state.categories;
        this.state.budget = Number(state.budget) || 0;
        this.persist(false);
        this.renderAll();
        this.toast('Quadro atualizado pela outra pessoa 🔄');
    },

    /* ---------- Helpers ---------- */
    formatBRL(value) {
        return Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    },

    formatDate(timestamp) {
        if (!timestamp) return '—';
        const d = new Date(timestamp);
        return isNaN(d.getTime()) ? '—' : d.toLocaleDateString('pt-BR');
    },

    toDateInput(timestamp) {
        if (!timestamp) return '';
        const d = new Date(timestamp);
        return isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
    },

    escapeHtml(str) {
        return String(str == null ? '' : str).replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[c]));
    },

    uid(prefix = 'p') {
        return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
    },

    subtotal(p) { return Number(p.price || 0) * Number(p.qty || 1); },

    sum(list) { return list.reduce((acc, p) => acc + this.subtotal(p), 0); },

    getProduct(id) { return this.state.products.find(p => p.id === id); },
    getDeal(id) { return this.state.deals.find(d => d.id === id); },

    priorityLabel(p) { return { high: 'Alta', medium: 'Média', low: 'Baixa' }[p] || 'Média'; },

    installmentInfo(p) {
        const total = this.subtotal(p);
        const inst = p.installments || { enabled: false, count: 1, paid: [] };
        const enabled = !!inst.enabled;
        const count = enabled ? Math.min(60, Math.max(2, Number(inst.count) || 2)) : 1;
        const per = total / count;
        const paidList = enabled ? (inst.paid || []) : (p.status === 'paid' ? [1] : []);
        const paidCount = Math.min(count, paidList.length);
        const paidValue = per * paidCount;
        const remaining = Math.max(0, total - paidValue);
        const pct = total > 0 ? Math.min(100, Math.round(paidValue / total * 100)) : 100;
        return { total, enabled, count, per, paidCount, paidValue, remaining, pct };
    },

    // Valor ainda comprometido: parcelas pagas não contam mais como "a pagar"
    openAmount(p) {
        if (p.status === 'pending') return this.subtotal(p);
        if (p.status === 'bought') return this.installmentInfo(p).remaining;
        return 0;
    },

    // Valor já pago: compras liquidadas + parcelas pagas de compras em andamento
    paidAmount(p) {
        if (p.status === 'paid') return this.subtotal(p);
        if (p.status === 'bought') return this.installmentInfo(p).paidValue;
        return 0;
    },

    /* ---------- Navegação ---------- */
    goTo(section) {
        this.currentSection = section;
        document.querySelectorAll('.nav-link').forEach(link => {
            link.classList.toggle('active', link.dataset.section === section);
        });
        document.querySelectorAll('.page').forEach(page => {
            page.classList.toggle('active', page.id === `section-${section}`);
        });
        const titles = {
            dashboard: ['Painel', 'Visão geral do seu planejamento'],
            products: ['Minha Lista', 'Tudo o que você quer comprar para casa'],
            bought: ['Comprados', 'Histórico de compras liquidadas e preços pagos'],
            deals: ['Pechinchas', 'Promoções salvas para pesquisar antes de comprar'],
            settings: ['Configurações', 'Orçamento, categorias e backup']
        };
        const [title, subtitle] = titles[section] || titles.dashboard;
        document.getElementById('pageTitle').textContent = title;
        document.getElementById('pageSubtitle').textContent = subtitle;
        document.getElementById('btnAddProduct').style.display =
            (section === 'dashboard' || section === 'products') ? 'inline-flex' : 'none';
        document.getElementById('btnAddDeal').style.display = section === 'deals' ? 'inline-flex' : 'none';
        document.getElementById('sidebar').classList.remove('open');
        document.getElementById('sidebarOverlay').classList.remove('open');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    },

    /* ---------- Render ---------- */
    renderAll() {
        this.renderDashboard();
        this.renderProducts();
        this.renderBought();
        this.renderDeals();
        this.renderSettings();
        document.getElementById('navProductCount').textContent =
            this.state.products.filter(p => p.status !== 'paid').length;
        document.getElementById('navBoughtCount').textContent =
            this.state.products.filter(p => p.status === 'paid').length;
        document.getElementById('navDealsCount').textContent = this.state.deals.length;
        Sync.refreshStatus();
    },

    renderDashboard() {
        const products = this.state.products;
        const active = products.filter(p => p.status !== 'paid');
        const pending = products.filter(p => p.status === 'pending');
        const installing = products.filter(p => p.status === 'bought');
        const paid = products.filter(p => p.status === 'paid');
        const planned = products.reduce((acc, p) => acc + this.openAmount(p), 0);
        const paidTotal = products.reduce((acc, p) => acc + this.paidAmount(p), 0);
        const openTotal = installing.reduce((acc, p) => acc + this.openAmount(p), 0);
        const budget = Number(this.state.budget) || 0;

        document.getElementById('statPlanned').textContent = this.formatBRL(planned);
        document.getElementById('statRemaining').textContent = this.formatBRL(this.sum(pending));
        document.getElementById('statInstallment').textContent = this.formatBRL(openTotal);
        document.getElementById('statBought').textContent = this.formatBRL(paidTotal);
        document.getElementById('statBudget').textContent = budget ? this.formatBRL(budget) : '—';
        document.getElementById('statPlannedCount').textContent = `${active.length} em aberto`;
        document.getElementById('statRemainingCount').textContent = `${pending.length} pendentes`;
        document.getElementById('statInstallmentCount').textContent = `${installing.length} em aberto`;
        document.getElementById('statBoughtCount').textContent = `${paid.length} liquidados`;

        const diff = budget - planned;
        const statusEl = document.getElementById('statBudgetStatus');
        if (!budget) statusEl.textContent = 'Não definido';
        else if (diff >= 0) statusEl.textContent = `Sobra de ${this.formatBRL(diff)}`;
        else statusEl.textContent = `Acima em ${this.formatBRL(-diff)}`;

        const pct = budget > 0 ? Math.floor((planned / budget) * 100) : 0;
        document.getElementById('budgetUsedLabel').textContent =
            `${this.formatBRL(planned)} de ${budget ? this.formatBRL(budget) : '—'}`;
        document.getElementById('budgetPercentLabel').textContent = budget ? `${pct}%` : '—';
        const fill = document.getElementById('budgetProgressFill');
        fill.style.width = budget ? Math.min(pct, 100) + '%' : '0%';
        fill.classList.toggle('over', budget > 0 && planned > budget);
        document.getElementById('budgetHint').textContent = !budget
            ? 'Defina um orçamento em Configurações para acompanhar seu limite.'
            : planned > budget
                ? 'Atenção: seu planejamento passou do limite. Revise prioridades ou aumente o orçamento.'
                : `Você ainda pode planejar ${this.formatBRL(diff)}. Já pago (à vista + parcelas): ${this.formatBRL(paidTotal)}.`;

        const topPriority = pending.filter(p => p.priority === 'high')
            .sort((a, b) => this.subtotal(b) - this.subtotal(a)).slice(0, 5);
        document.getElementById('priorityList').innerHTML = topPriority.length
            ? topPriority.map(p => `
                <div class="priority-item">
                    <span class="priority-dot"></span>
                    <div class="priority-info">
                        <div class="priority-name">${this.escapeHtml(p.name)}</div>
                        <div class="priority-meta">${this.escapeHtml(p.category || 'Sem categoria')} · ${p.qty}x</div>
                    </div>
                    <span class="priority-price">${this.formatBRL(this.subtotal(p))}</span>
                </div>`).join('')
            : '<p class="empty-mini">Nenhuma prioridade alta pendente. Tudo sob controle! 🌿</p>';

        const recent = [...active].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 6);
        document.getElementById('recentList').innerHTML = recent.length
            ? recent.map(p => `
                <div class="recent-item">
                    <div class="recent-thumb">${p.photo ? `<img src="${this.escapeHtml(p.photo)}" alt="Foto de ${this.escapeHtml(p.name)}">` : '<i class="fas fa-box"></i>'}</div>
                    <div class="recent-info">
                        <div class="recent-name">${this.escapeHtml(p.name)}</div>
                        <div class="recent-price">${this.formatBRL(this.subtotal(p))} · ${p.status === 'bought' ? 'em parcelas' : 'pendente'}</div>
                    </div>
                </div>`).join('')
            : '<p class="empty-mini">Sua lista está vazia. Adicione o primeiro produto!</p>';

        document.getElementById('heroAddBtn').style.display = active.length ? 'none' : 'inline-flex';
    },

    currentFilters() {
        return {
            search: document.getElementById('searchInput').value.trim().toLowerCase(),
            category: document.getElementById('filterCategory').value,
            status: document.getElementById('filterStatus').value,
            priority: document.getElementById('filterPriority').value,
            sort: document.getElementById('sortBy').value
        };
    },

    filteredProducts() {
        const f = this.currentFilters();
        let list = this.state.products.filter(p => {
            if (p.status === 'paid') return false;
            const text = `${p.name} ${p.notes} ${p.link} ${p.category}`.toLowerCase();
            if (f.search && !text.includes(f.search)) return false;
            if (f.category && p.category !== f.category) return false;
            if (f.status && p.status !== f.status) return false;
            if (f.priority && p.priority !== f.priority) return false;
            return true;
        });
        const order = { high: 0, medium: 1, low: 2 };
        list.sort((a, b) => {
            switch (f.sort) {
                case 'oldest': return (a.createdAt || 0) - (b.createdAt || 0);
                case 'name': return a.name.localeCompare(b.name, 'pt-BR');
                case 'price-desc': return this.subtotal(b) - this.subtotal(a);
                case 'price-asc': return this.subtotal(a) - this.subtotal(b);
                case 'priority': return (order[a.priority] ?? 1) - (order[b.priority] ?? 1);
                case 'manual': return 0; // mantém a ordem do array (arrastar)
                default: return (b.createdAt || 0) - (a.createdAt || 0);
            }
        });
        return list;
    },

    renderProducts() {
        const list = this.filteredProducts();
        const grid = document.getElementById('productsGrid');
        const f = this.currentFilters();
        const canDrag = !f.search && !f.category && !f.status && !f.priority && f.sort === 'manual';
        document.getElementById('dragHint').textContent =
            canDrag && list.length > 1 ? 'Arraste pela alça para reordenar' : '';
        document.getElementById('resultsCount').textContent =
            `${list.length} ${list.length === 1 ? 'produto' : 'produtos'} · ${this.formatBRL(list.reduce((acc, p) => acc + this.openAmount(p), 0))} em aberto`;

        if (!list.length) {
            const f = this.currentFilters();
            const hasFilters = f.search || f.category || f.status || f.priority;
            grid.innerHTML = `
                <div class="empty-state">
                    <i class="fas fa-${hasFilters ? 'magnifying-glass' : 'basket-shopping'}"></i>
                    <h3>${hasFilters ? 'Nenhum resultado encontrado' : 'Sua lista está vazia'}</h3>
                    <p>${hasFilters ? 'Tente ajustar os filtros.' : 'Adicione produtos para começar a planejar suas compras.'}</p>
                    ${hasFilters ? '' : '<button class="btn btn-primary" style="margin-top:18px" onclick="App.openProductModal()"><i class="fas fa-plus"></i> Novo produto</button>'}
                </div>`;
            return;
        }

        grid.innerHTML = list.map(p => {
            const info = this.installmentInfo(p);
            const badges = [
                `<span class="badge ${p.priority || 'medium'}">${this.priorityLabel(p.priority)}</span>`,
                p.status === 'bought'
                    ? `<span class="badge parcelas">${info.count}x parcelado</span>`
                    : '<span class="badge" style="background:var(--surface-3);color:var(--muted)">Pendente</span>'
            ].join('');
            const progress = p.status === 'bought' ? `
                <div class="installment-box">
                    <div class="installment-top">
                        <span class="installment-percent">${info.pct}% pago</span>
                        <span class="installment-value">${this.formatBRL(info.paidValue)} / ${this.formatBRL(info.total)}</span>
                    </div>
                    <div class="installment-bar"><div class="installment-fill" style="width:${info.pct}%"></div></div>
                    <div class="installment-bottom">
                        <span>${info.paidCount} de ${info.count} parcelas pagas</span>
                        <span>Restante <strong>${this.formatBRL(info.remaining)}</strong></span>
                    </div>
                </div>` : '';
            const actions = p.status === 'bought'
                ? `<button class="btn btn-sm btn-pay" data-action="pay" title="Marcar próxima parcela como paga"><i class="fas fa-credit-card"></i> Pagar parcela</button>
                   <button class="btn btn-sm btn-quit" data-action="quit" title="Quitar todas as parcelas"><i class="fas fa-check-double"></i> Quitar</button>
                   <button class="btn btn-sm btn-toggle" data-action="unbuy" title="Desfazer compra e voltar à lista"><i class="fas fa-rotate-left"></i></button>
                   <button class="btn btn-sm btn-edit" data-action="edit" title="Editar"><i class="fas fa-pencil"></i></button>
                   <button class="btn btn-sm btn-delete" data-action="delete" title="Excluir"><i class="fas fa-trash"></i></button>`
                : `<button class="btn btn-sm btn-toggle" data-action="buy" title="Marcar como comprado"><i class="fas fa-check"></i> Comprado</button>
                   <button class="btn btn-sm btn-edit" data-action="edit" title="Editar"><i class="fas fa-pencil"></i></button>
                   <button class="btn btn-sm btn-delete" data-action="delete" title="Excluir"><i class="fas fa-trash"></i></button>`;
            return `
            <article class="product-card" data-id="${p.id}" draggable="${canDrag}" data-draggable="${canDrag}">
                <div class="product-image">
                    ${p.photo ? `<img src="${this.escapeHtml(p.photo)}" alt="Foto de ${this.escapeHtml(p.name)}"><span class="zoom-hint"><i class="fas fa-magnifying-glass"></i></span>` : '<i class="fas fa-box-open"></i>'}
                    ${canDrag ? '<span class="drag-handle" title="Arraste para reordenar"><i class="fas fa-grip-vertical"></i></span>' : ''}
                    <div class="product-badges">${badges}</div>
                </div>
                <div class="product-body">
                    <span class="product-category">${this.escapeHtml(p.category || 'Sem categoria')}</span>
                    <h3 class="product-name">${this.escapeHtml(p.name)}</h3>
                    ${p.notes ? `<p class="product-notes">${this.escapeHtml(p.notes)}</p>` : ''}
                    ${p.link ? `<a class="product-link" href="${this.escapeHtml(p.link)}" target="_blank" rel="noopener noreferrer" data-action="open-link"><i class="fas fa-link"></i> Ver link do produto</a>` : ''}
                    <div class="product-price-row">
                        <span class="product-price">${this.formatBRL(info.total)}</span>
                        <span class="product-qty">${p.qty}x ${this.formatBRL(p.price)}</span>
                    </div>
                    ${progress}
                </div>
                <div class="product-footer compact-actions">${actions}</div>
            </article>`;
        }).join('');
    },

    renderBought() {
        const list = this.state.products.filter(p => p.status === 'paid')
            .sort((a, b) => (b.purchaseDate || b.createdAt || 0) - (a.purchaseDate || a.createdAt || 0));
        const total = this.sum(list);
        const withInstallments = list.filter(p => p.installments?.enabled).length;
        document.getElementById('boughtSummary').innerHTML = `
            <div class="summary-chip"><span>Total pago</span><strong>${this.formatBRL(total)}</strong></div>
            <div class="summary-chip"><span>Itens liquidados</span><strong>${list.length}</strong></div>
            <div class="summary-chip"><span>Compras parceladas</span><strong>${withInstallments}</strong></div>`;

        const grid = document.getElementById('boughtGrid');
        if (!list.length) {
            grid.innerHTML = `
                <div class="empty-state">
                    <i class="fas fa-receipt"></i>
                    <h3>Nenhuma compra liquidada ainda</h3>
                    <p>Quando um produto for totalmente pago, ele aparece aqui com valor e data da compra.</p>
                </div>`;
            return;
        }

        grid.innerHTML = list.map(p => {
            const info = this.installmentInfo(p);
            const diff = p.currentPrice == null ? null : Number(p.currentPrice) - info.total;
            const diffHtml = diff == null
                ? '<span class="price-diff same">Compare com o preço de hoje</span>'
                : Math.abs(diff) < 0.01
                    ? '<span class="price-diff same">Mesmo preço</span>'
                    : `<span class="price-diff ${diff > 0 ? 'up' : 'down'}">${diff > 0 ? 'Subiu' : 'Caiu'} ${this.formatBRL(Math.abs(diff))}</span>`;
            return `
            <article class="product-card" data-id="${p.id}">
                <div class="product-image">
                    ${p.photo ? `<img src="${this.escapeHtml(p.photo)}" alt="Foto de ${this.escapeHtml(p.name)}"><span class="zoom-hint"><i class="fas fa-magnifying-glass"></i></span>` : '<i class="fas fa-receipt"></i>'}
                    <div class="product-badges"><span class="badge bought"><i class="fas fa-check"></i> Liquidado</span></div>
                </div>
                <div class="product-body">
                    <span class="product-category">${this.escapeHtml(p.category || 'Sem categoria')}</span>
                    <h3 class="product-name">${this.escapeHtml(p.name)}</h3>
                    <div class="bought-meta">
                        <span><i class="fas fa-calendar"></i> ${this.formatDate(p.purchaseDate || p.createdAt)}</span>
                        <span><i class="fas fa-credit-card"></i> ${info.enabled ? `${info.count}x de ${this.formatBRL(info.per)} (${info.count}/${info.count})` : 'À vista'}</span>
                    </div>
                    <div class="product-price-row">
                        <span class="product-price">${this.formatBRL(info.total)}</span>
                        <span class="product-qty">${p.qty}x na época</span>
                    </div>
                    <div class="current-price-row">
                        <input type="number" class="current-price-input" min="0" step="0.01" placeholder="Preço hoje" value="${p.currentPrice ?? ''}">
                        <button class="btn btn-sm btn-outline" data-action="update-price">Atualizar</button>
                        ${diffHtml}
                    </div>
                </div>
                <div class="product-footer compact-actions">
                    <button class="btn btn-sm btn-toggle" data-action="unbuy" title="Voltar para a lista principal"><i class="fas fa-rotate-left"></i> Voltar à lista</button>
                    <button class="btn btn-sm btn-edit" data-action="edit" title="Editar"><i class="fas fa-pencil"></i> Editar</button>
                    <button class="btn btn-sm btn-delete" data-action="delete" title="Excluir"><i class="fas fa-trash"></i> Excluir</button>
                </div>
            </article>`;
        }).join('');
    },

    filteredDeals() {
        const search = document.getElementById('dealSearch').value.trim().toLowerCase();
        const sort = document.getElementById('dealSort').value;
        let list = this.state.deals.filter(d => {
            const text = `${d.name} ${d.store} ${d.notes} ${d.link}`.toLowerCase();
            return !search || text.includes(search);
        });
        list.sort((a, b) => {
            if (sort === 'price-asc') return a.price - b.price;
            if (sort === 'price-desc') return b.price - a.price;
            if (sort === 'name') return a.name.localeCompare(b.name, 'pt-BR');
            return (b.createdAt || 0) - (a.createdAt || 0);
        });
        return list;
    },

    renderDeals() {
        const list = this.filteredDeals();
        document.getElementById('dealsCount').textContent = `${list.length} ${list.length === 1 ? 'pechincha' : 'pechinchas'}`;
        const grid = document.getElementById('dealsGrid');
        if (!list.length) {
            grid.innerHTML = `
                <div class="empty-state">
                    <i class="fas fa-tag"></i>
                    <h3>Nenhuma pechincha salva</h3>
                    <p>Quando encontrar uma promoção interessante, salve aqui para comparar depois.</p>
                    <button class="btn btn-primary" style="margin-top:18px" onclick="App.openDealModal()"><i class="fas fa-plus"></i> Nova pechincha</button>
                </div>`;
            return;
        }

        grid.innerHTML = list.map(d => {
            const badges = `<span class="badge" style="background:var(--accent);color:#fff">Pechincha</span>` +
                (d.converted ? '<span class="badge converted">Na lista</span>' : '');
            return `
            <article class="product-card" data-id="${d.id}">
                <div class="product-image">
                    ${d.photo ? `<img src="${this.escapeHtml(d.photo)}" alt="Foto de ${this.escapeHtml(d.name)}"><span class="zoom-hint"><i class="fas fa-magnifying-glass"></i></span>` : '<i class="fas fa-tag"></i>'}
                    <div class="product-badges">${badges}</div>
                </div>
                <div class="product-body">
                    <span class="product-category">${this.escapeHtml(d.store || 'Loja não informada')} · ${this.formatDate(d.createdAt)}</span>
                    <h3 class="product-name">${this.escapeHtml(d.name)}</h3>
                    ${d.notes ? `<p class="product-notes">${this.escapeHtml(d.notes)}</p>` : ''}
                    ${d.link ? `<a class="product-link" href="${this.escapeHtml(d.link)}" target="_blank" rel="noopener noreferrer" data-action="open-link"><i class="fas fa-link"></i> Ver oferta</a>` : ''}
                    <div class="product-price-row"><span class="product-price">${this.formatBRL(d.price)}</span></div>
                </div>
                <div class="product-footer compact-actions">
                    <button class="btn btn-sm ${d.converted ? 'btn-quit' : 'btn-pay'}" data-action="convert" ${d.converted ? 'disabled' : ''}><i class="fas fa-${d.converted ? 'check' : 'plus'}"></i> ${d.converted ? 'Na lista' : 'Adicionar à lista'}</button>
                    <button class="btn btn-sm btn-edit" data-action="edit" title="Editar"><i class="fas fa-pencil"></i></button>
                    <button class="btn btn-sm btn-delete" data-action="delete" title="Excluir"><i class="fas fa-trash"></i></button>
                </div>
            </article>`;
        }).join('');
    },

    renderSettings() {
        document.getElementById('budgetInput').value = this.state.budget || '';
        document.getElementById('inviterNameInput').value = this.state.profileName || 'Eu';
        document.getElementById('currentVersionLabel').textContent = Updater.VERSION;
        document.getElementById('availableVersionLabel').textContent =
            Updater.latest?.version ? Updater.latest.version : 'Não verificado';
        const list = document.getElementById('categoryList');
        list.innerHTML = this.state.categories.length
            ? this.state.categories.map((cat, index) => `
                <span class="category-chip">${this.escapeHtml(cat)}
                    <button data-cat-index="${index}" title="Remover categoria"><i class="fas fa-xmark"></i></button>
                </span>`).join('')
            : '<p class="no-category">Nenhuma categoria cadastrada.</p>';

        ['filterCategory', 'productCategory'].forEach(id => {
            const el = document.getElementById(id);
            const current = el.value;
            const placeholder = id === 'filterCategory' ? '<option value="">Todas as categorias</option>' : '<option value="">Sem categoria</option>';
            el.innerHTML = placeholder + this.state.categories.map(cat =>
                `<option value="${this.escapeHtml(cat)}">${this.escapeHtml(cat)}</option>`).join('');
            el.value = current;
        });
        Sync.refreshStatus();
    },

    /* ---------- Modal de produto ---------- */
    openProductModal(id = null, markBought = false) {
        this.editingId = id;
        const product = id ? this.getProduct(id) : null;
        const form = document.getElementById('productForm');
        form.reset();
        this.photoValue = product ? (product.photo || '') : '';
        const inst = product?.installments;
        this.modalPaidInstallments = inst?.enabled && Array.isArray(inst.paid) ? [...inst.paid] : [];

        document.getElementById('modalTitle').textContent = product ? 'Editar Produto' : 'Novo Produto';
        document.getElementById('productName').value = product?.name || '';
        document.getElementById('productCategory').value = product?.category || '';
        document.getElementById('productPriority').value = product?.priority || 'medium';
        document.getElementById('productPrice').value = product?.price ?? '';
        document.getElementById('productQty').value = product?.qty ?? 1;
        document.getElementById('productLink').value = product?.link || '';
        document.getElementById('productNotes').value = product?.notes || '';
        document.getElementById('photoUrlInput').value = '';

        const bought = markBought || !!product && product.status !== 'pending';
        document.getElementById('productBought').checked = bought;
        document.getElementById('purchaseDate').value = this.toDateInput(product?.purchaseDate || Date.now());
        document.getElementById('installmentEnabled').checked = !!inst?.enabled;
        document.getElementById('installmentCount').value = inst?.count || 2;
        this.updatePurchaseSection();
        this.updatePhotoPreview();

        document.getElementById('productModal').classList.add('open');
        setTimeout(() => document.getElementById('productName').focus(), 60);
    },

    closeProductModal() {
        document.getElementById('productModal').classList.remove('open');
        this.editingId = null;
    },

    updatePhotoPreview() {
        const box = document.getElementById('photoPreview');
        box.innerHTML = this.photoValue
            ? `<img src="${this.escapeHtml(this.photoValue)}" alt="Prévia da foto">`
            : '<i class="fas fa-image"></i><span>Sem foto</span>';
    },

    updatePurchaseSection() {
        const bought = document.getElementById('productBought').checked;
        document.getElementById('purchaseSection').style.display = bought ? 'block' : 'none';
        const enabled = bought && document.getElementById('installmentEnabled').checked;
        document.getElementById('installmentFields').style.display = enabled ? 'flex' : 'none';
        if (enabled) this.updateInstallmentUI();
    },

    updateInstallmentUI() {
        const price = parseFloat(document.getElementById('productPrice').value) || 0;
        const qty = parseInt(document.getElementById('productQty').value, 10) || 1;
        const count = Math.min(60, Math.max(2, parseInt(document.getElementById('installmentCount').value, 10) || 2));
        document.getElementById('installmentHint').textContent =
            `${count} parcelas de ${this.formatBRL(price * qty / count)} (total ${this.formatBRL(price * qty)}).`;
        const checks = document.getElementById('installmentChecks');
        checks.innerHTML = Array.from({ length: count }, (_, i) => {
            const n = i + 1;
            const checked = this.modalPaidInstallments.includes(n);
            return `<label><input type="checkbox" value="${n}" ${checked ? 'checked' : ''}> ${n}ª</label>`;
        }).join('');
    },

    saveProduct(e) {
        e.preventDefault();
        const name = document.getElementById('productName').value.trim();
        const price = parseFloat(document.getElementById('productPrice').value);
        const qty = parseInt(document.getElementById('productQty').value, 10) || 1;
        if (!name || isNaN(price) || price < 0) {
            this.toast('Preencha o nome e um preço válido.');
            return;
        }

        let photo = this.photoValue;
        const urlInput = document.getElementById('photoUrlInput').value.trim();
        if (urlInput && !photo) photo = urlInput;

        const bought = document.getElementById('productBought').checked;
        const instEnabled = bought && document.getElementById('installmentEnabled').checked;
        const count = instEnabled ? Math.min(60, Math.max(2, parseInt(document.getElementById('installmentCount').value, 10) || 2)) : 1;
        const paidChecks = instEnabled
            ? [...document.querySelectorAll('#installmentChecks input:checked')].map(el => Number(el.value))
            : [];
        let status = 'pending';
        let purchaseDate = null;
        let installments = { enabled: false, count: 1, paid: [] };

        if (bought) {
            const dateValue = document.getElementById('purchaseDate').value;
            purchaseDate = dateValue ? new Date(dateValue + 'T12:00:00').getTime() : Date.now();
            status = instEnabled && paidChecks.length < count ? 'bought' : 'paid';
            installments = {
                enabled: instEnabled,
                count,
                paid: instEnabled ? paidChecks : [1]
            };
        }

        const data = {
            name,
            category: document.getElementById('productCategory').value,
            priority: document.getElementById('productPriority').value,
            price,
            qty,
            link: document.getElementById('productLink').value.trim(),
            photo,
            notes: document.getElementById('productNotes').value.trim(),
            status,
            purchaseDate,
            installments,
            bought: status !== 'pending'
        };

        const wasEditing = !!this.editingId;
        if (wasEditing) {
            const product = this.getProduct(this.editingId);
            if (product) Object.assign(product, data);
        } else {
            this.state.products.unshift({ id: this.uid(), createdAt: Date.now(), currentPrice: null, ...data });
        }

        if (this.persist()) {
            this.closeProductModal();
            this.renderAll();
            this.toast(wasEditing ? 'Produto atualizado!' : 'Produto adicionado à lista!');
        }
    },

    markBought(id) {
        this.openProductModal(id, true);
    },

    payInstallment(id) {
        const p = this.getProduct(id);
        if (!p || p.status !== 'bought') return;
        const info = this.installmentInfo(p);
        const paid = p.installments.paid || [];
        const next = Array.from({ length: info.count }, (_, i) => i + 1).find(n => !paid.includes(n));
        if (!next) { this.liquidate(id); return; }
        paid.push(next);
        p.installments.paid = paid;
        if (paid.length >= info.count) p.status = 'paid';
        this.persist();
        this.renderAll();
        this.toast(p.status === 'paid' ? 'Última parcela paga. Compra liquidada! 🎉' : `Parcela ${next} de ${info.count} marcada como paga.`);
    },

    liquidate(id) {
        const p = this.getProduct(id);
        if (!p) return;
        const info = this.installmentInfo(p);
        p.installments.paid = Array.from({ length: info.count }, (_, i) => i + 1);
        p.status = 'paid';
        if (!p.purchaseDate) p.purchaseDate = Date.now();
        this.persist();
        this.renderAll();
        this.toast('Compra liquidada e movida para Comprados!');
    },

    unbuyProduct(id) {
        const p = this.getProduct(id);
        if (!p) return;
        p.status = 'pending';
        p.purchaseDate = null;
        p.installments = { enabled: false, count: 1, paid: [] };
        p.currentPrice = null;
        p.bought = false;
        this.persist();
        this.renderAll();
        this.toast('Produto voltou para a lista principal.');
    },

    moveProduct(fromId, toId) {
        const from = this.state.products.findIndex(p => p.id === fromId);
        const to = this.state.products.findIndex(p => p.id === toId);
        if (from < 0 || to < 0 || from === to) return;
        const [item] = this.state.products.splice(from, 1);
        this.state.products.splice(to, 0, item);
        this.persist();
        this.renderAll();
    },

    bindDragReorder() {
        const grid = document.getElementById('productsGrid');
        let draggedId = null;
        const clear = () => {
            grid.querySelectorAll('.dragging, .drag-over').forEach(el => el.classList.remove('dragging', 'drag-over'));
            draggedId = null;
        };

        grid.addEventListener('dragstart', e => {
            const card = e.target.closest('[data-id]');
            if (!card || card.dataset.draggable !== 'true') { e.preventDefault(); return; }
            draggedId = card.dataset.id;
            card.classList.add('dragging');
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', draggedId);
        });
        grid.addEventListener('dragover', e => {
            const card = e.target.closest('[data-id]');
            if (!card || !draggedId || card.dataset.id === draggedId) return;
            e.preventDefault();
            grid.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over'));
            card.classList.add('drag-over');
        });
        grid.addEventListener('dragleave', e => {
            const card = e.target.closest('[data-id]');
            if (card) card.classList.remove('drag-over');
        });
        grid.addEventListener('drop', e => {
            const card = e.target.closest('[data-id]');
            if (!card || !draggedId) return;
            e.preventDefault();
            const fromId = draggedId;
            const targetId = card.dataset.id;
            clear();
            this.moveProduct(fromId, targetId);
        });
        grid.addEventListener('dragend', clear);

        // Toque: pressione e segure a alça por ~250ms, depois arraste
        let touchTimer = null;
        let touchDragging = false;
        let touchId = null;
        grid.addEventListener('touchstart', e => {
            const handle = e.target.closest('.drag-handle');
            if (!handle) return;
            const card = handle.closest('[data-id]');
            if (!card || card.dataset.draggable !== 'true') return;
            touchId = card.dataset.id;
            touchTimer = setTimeout(() => {
                touchDragging = true;
                card.classList.add('dragging');
            }, 250);
        }, { passive: true });
        grid.addEventListener('touchmove', e => {
            if (!touchDragging) return;
            e.preventDefault();
            const t = e.touches[0];
            const target = document.elementFromPoint(t.clientX, t.clientY)?.closest('[data-id]');
            grid.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over'));
            if (target && target.dataset.id !== touchId) target.classList.add('drag-over');
        }, { passive: false });
        grid.addEventListener('touchend', e => {
            clearTimeout(touchTimer);
            if (!touchDragging) return;
            const t = e.changedTouches[0];
            const target = document.elementFromPoint(t.clientX, t.clientY)?.closest('[data-id]');
            const from = touchId;
            touchDragging = false;
            touchId = null;
            clear();
            if (target && target.dataset.id !== from) this.moveProduct(from, target.dataset.id);
        });
    },

    /* ---------- Modal de pechincha ---------- */
    openDealModal(id = null) {
        this.editingDealId = id;
        const deal = id ? this.getDeal(id) : null;
        document.getElementById('dealForm').reset();
        this.dealPhotoValue = deal ? (deal.photo || '') : '';
        document.getElementById('dealModalTitle').textContent = deal ? 'Editar Pechincha' : 'Nova Pechincha';
        document.getElementById('dealName').value = deal?.name || '';
        document.getElementById('dealPrice').value = deal?.price ?? '';
        document.getElementById('dealStore').value = deal?.store || '';
        document.getElementById('dealLink').value = deal?.link || '';
        document.getElementById('dealNotes').value = deal?.notes || '';
        document.getElementById('dealPhotoUrl').value = '';
        this.updateDealPhotoPreview();
        document.getElementById('dealModal').classList.add('open');
        setTimeout(() => document.getElementById('dealName').focus(), 60);
    },

    closeDealModal() {
        document.getElementById('dealModal').classList.remove('open');
        this.editingDealId = null;
    },

    updateDealPhotoPreview() {
        const box = document.getElementById('dealPhotoPreview');
        box.innerHTML = this.dealPhotoValue
            ? `<img src="${this.escapeHtml(this.dealPhotoValue)}" alt="Prévia da foto">`
            : '<i class="fas fa-image"></i><span>Sem foto</span>';
    },

    saveDeal(e) {
        e.preventDefault();
        const name = document.getElementById('dealName').value.trim();
        const price = parseFloat(document.getElementById('dealPrice').value);
        if (!name || isNaN(price) || price < 0) { this.toast('Preencha o nome e um preço válido.'); return; }
        let photo = this.dealPhotoValue;
        const url = document.getElementById('dealPhotoUrl').value.trim();
        if (url && !photo) photo = url;
        const data = {
            name,
            price,
            store: document.getElementById('dealStore').value.trim(),
            link: document.getElementById('dealLink').value.trim(),
            photo,
            notes: document.getElementById('dealNotes').value.trim()
        };
        const wasEditing = !!this.editingDealId;
        if (wasEditing) {
            const deal = this.getDeal(this.editingDealId);
            if (deal) Object.assign(deal, data);
        } else {
            this.state.deals.unshift({ id: this.uid('d'), createdAt: Date.now(), converted: false, ...data });
        }
        if (this.persist()) {
            this.closeDealModal();
            this.renderAll();
            this.toast(wasEditing ? 'Pechincha atualizada!' : 'Pechincha salva!');
        }
    },

    convertDeal(id) {
        const deal = this.getDeal(id);
        if (!deal || deal.converted) return;
        this.state.products.unshift({
            id: this.uid(),
            name: deal.name,
            category: '',
            price: deal.price,
            qty: 1,
            link: deal.link,
            photo: deal.photo,
            notes: deal.notes || (deal.store ? `Pechincha vista em ${deal.store}` : 'Pechincha salva'),
            priority: 'medium',
            status: 'pending',
            purchaseDate: null,
            installments: { enabled: false, count: 1, paid: [] },
            currentPrice: null,
            createdAt: Date.now(),
            bought: false
        });
        deal.converted = true;
        if (this.persist()) {
            this.renderAll();
            this.toast('Pechincha adicionada à sua lista!');
        }
    },

    deleteDeal(id) {
        const deal = this.getDeal(id);
        if (!deal) return;
        this.askConfirm('Excluir pechincha?', `Remover "${deal.name}" das pechinchas?`, () => {
            this.state.deals = this.state.deals.filter(d => d.id !== id);
            this.persist();
            this.renderAll();
            this.toast('Pechincha removida.');
        }, 'Excluir');
    },

    /* ---------- Diálogo de confirmação ---------- */
    askConfirm(title, message, callback, okLabel = 'Confirmar') {
        document.getElementById('confirmTitle').textContent = title;
        document.getElementById('confirmMessage').textContent = message;
        document.getElementById('confirmOkBtn').innerHTML = `<i class="fas fa-trash"></i> ${okLabel}`;
        this.confirmCallback = callback;
        document.getElementById('confirmModal').classList.add('open');
    },

    closeConfirm() {
        document.getElementById('confirmModal').classList.remove('open');
        this.confirmCallback = null;
    },

    deleteProduct(id) {
        const product = this.getProduct(id);
        if (!product) return;
        this.askConfirm('Excluir produto?', `Tem certeza que deseja remover "${product.name}"?`, () => {
            this.state.products = this.state.products.filter(p => p.id !== id);
            this.persist();
            this.renderAll();
            this.toast('Produto removido.');
        }, 'Excluir');
    },

    /* ---------- Configurações ---------- */
    saveBudget() {
        const value = parseFloat(document.getElementById('budgetInput').value);
        this.state.budget = (isNaN(value) || value < 0) ? 0 : value;
        this.persist();
        this.renderAll();
        this.toast(this.state.budget ? 'Orçamento atualizado!' : 'Orçamento removido.');
    },

    addCategory() {
        const input = document.getElementById('newCategoryInput');
        const name = input.value.trim();
        if (!name) return;
        if (this.state.categories.some(c => c.toLowerCase() === name.toLowerCase())) {
            this.toast('Essa categoria já existe.');
            return;
        }
        this.state.categories.push(name);
        input.value = '';
        this.persist();
        this.renderSettings();
        this.toast('Categoria adicionada!');
    },

    removeCategory(index) {
        const cat = this.state.categories[index];
        const inUse = this.state.products.filter(p => p.category === cat).length;
        this.askConfirm('Remover categoria?',
            inUse ? `A categoria "${cat}" está em ${inUse} produto(s). Os produtos serão mantidos sem categoria.` : `Remover a categoria "${cat}"?`,
            () => {
                this.state.categories.splice(index, 1);
                this.persist();
                this.renderAll();
                this.toast('Categoria removida.');
            }, 'Remover');
    },

    /* ---------- Sincronização ---------- */
    openSyncModal(mode = 'create') {
        document.getElementById('syncForm').reset();
        document.getElementById('syncMode').value = mode;
        document.getElementById('syncCodeGroup').style.display = mode === 'join' ? 'block' : 'none';
        document.getElementById('syncSubmitBtn').innerHTML =
            `<i class="fas fa-${mode === 'join' ? 'user-plus' : 'plus'}"></i> ${mode === 'join' ? 'Entrar no quadro' : 'Criar quadro'}`;
        const cfg = Sync.loadConfig();
        if (cfg?.url) document.getElementById('syncUrl').value = cfg.url;
        document.getElementById('syncModal').classList.add('open');
    },

    closeSyncModal() {
        document.getElementById('syncModal').classList.remove('open');
    },

    async saveSyncConfig(e) {
        e.preventDefault();
        const mode = document.getElementById('syncMode').value;
        const url = document.getElementById('syncUrl').value.trim();
        const password = document.getElementById('syncPassword').value;
        const rawCode = document.getElementById('syncCode').value.trim();
        // Permite colar o link de convite inteiro no campo de código
        if (/:\/\//.test(rawCode)) {
            this.closeSyncModal();
            this.handleInviteUrl(rawCode);
            return;
        }
        const code = rawCode.toUpperCase();
        if (!/^https?:\/\//i.test(url)) { this.toast('Informe uma URL válida (http://...).'); return; }
        if (mode === 'join' && code.length !== 6) { this.toast('O código do quadro tem 6 caracteres.'); return; }
        try {
            const result = mode === 'join'
                ? await Sync.joinRemote(url, code, password)
                : await Sync.createRemote(url, password, this.state);
            this.closeSyncModal();
            this.renderSettings();
            this.toast(`Quadro ${result} conectado! Compartilhe o código.`);
        } catch (err) {
            this.toast((err.message || 'Não foi possível conectar.') + ' Confira se o celular está na mesma rede e se o servidor está rodando.');
        }
    },

    async testConnection() {
        const url = document.getElementById('syncUrl').value.trim().replace(/\/+$/, '');
        const result = document.getElementById('syncTestResult');
        result.textContent = 'Testando...';
        try {
            const res = await fetch(url + '/', { cache: 'no-store' });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const data = await res.json();
            result.textContent = data.ok ? 'Servidor acessível ✓' : 'Servidor respondeu, mas com formato inesperado.';
        } catch (e) {
            result.textContent = 'Falha: ' + (e.message || 'sem conexão') + '. Verifique IP, Wi-Fi e firewall do PC.';
        }
    },

    copySyncCode() {
        const code = Sync.loadConfig()?.code;
        if (!code) return;
        navigator.clipboard?.writeText(code)
            .then(() => this.toast(`Código ${code} copiado!`))
            .catch(() => this.toast(`Código do quadro: ${code}`));
    },

    disconnectSync() {
        this.askConfirm('Desconectar quadro?', 'Este dispositivo voltará a salvar apenas localmente. Os dados atuais serão mantidos.', () => {
            Sync.disconnect();
            this.renderSettings();
            this.toast('Quadro desconectado.');
        }, 'Desconectar');
    },

    /* ---------- Convites ---------- */
    saveProfileName() {
        this.state.profileName = document.getElementById('inviterNameInput').value.trim() || 'Eu';
        this.persist();
        this.toast('Nome salvo para os convites.');
    },

    async createInvite() {
        const cfg = Sync.loadConfig();
        if (!cfg?.code || !cfg?.token) { this.toast('Entre em um quadro antes de convidar.'); return; }
        try {
            const id = await Sync.createInvite(cfg.url, this.state.profileName);
            const link = 'casacompras://invite?id=' + id +
                '&server=' + encodeURIComponent(cfg.url);
            document.getElementById('inviteLinkInput').value = link;
            document.getElementById('inviteLinkModal').classList.add('open');
        } catch (e) {
            this.toast(e.message || 'Não foi possível criar o convite.');
        }
    },

    copyInviteLink() {
        const input = document.getElementById('inviteLinkInput');
        input.select();
        input.setSelectionRange(0, 99999);
        navigator.clipboard?.writeText(input.value)
            .then(() => this.toast('Link copiado!'))
            .catch(() => document.execCommand('copy') && this.toast('Link copiado!'));
    },

    async handleInviteUrl(urlString) {
        try {
            const u = new URL(urlString);
            const id = u.searchParams.get('id') || u.searchParams.get('invite');
            const server = u.searchParams.get('server');
            if (!id || !server) return;
            const info = await Sync.fetchInvite(server, id);
            this.pendingInvite = { id, server, info };
            document.getElementById('inviteMessage').innerHTML =
                `<strong>${this.escapeHtml(info.inviterName)}</strong> te convidou para participar deste planejamento.`;
            document.getElementById('inviteModal').classList.add('open');
        } catch (e) {
            this.toast(e.message || 'Convite inválido ou expirado.');
        }
    },

    async acceptInvite() {
        if (!this.pendingInvite) return;
        try {
            const { id, server } = this.pendingInvite;
            const data = await Sync.respondInvite(server, id, 'accept');
            Sync.joinWithToken(server, data.code, data.token);
            this.pendingInvite = null;
            document.getElementById('inviteModal').classList.remove('open');
            this.renderSettings();
            this.toast('Convite aceito! Quadro sincronizado 🎉');
        } catch (e) {
            this.toast(e.message || 'Não foi possível aceitar o convite.');
        }
    },

    async declineInvite() {
        if (!this.pendingInvite) return;
        try {
            await Sync.respondInvite(this.pendingInvite.server, this.pendingInvite.id, 'decline');
        } catch (e) {
            // mesmo falhando, fecha o convite localmente
        }
        this.pendingInvite = null;
        document.getElementById('inviteModal').classList.remove('open');
        this.toast('Convite recusado.');
    },

    /* ---------- Backup ---------- */
    exportData() {
        const payload = {
            app: 'CasaCompras',
            version: 2,
            exportedAt: new Date().toISOString(),
            data: this.state
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `casacompras-backup-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        this.toast('Backup exportado com sucesso!');
    },

    importData(event) {
        const file = event.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            try {
                const parsed = JSON.parse(reader.result);
                const data = parsed.data || parsed;
                if (!Array.isArray(data.products)) throw new Error('Formato inválido');
                this.askConfirm('Importar backup?',
                    `Isso vai substituir seus dados atuais pelos ${data.products.length} produtos do arquivo.`,
                    () => {
                        this.state = {
                            products: data.products.map(p => Storage.normalizeProduct(p)),
                            deals: (Array.isArray(data.deals) ? data.deals : []).map(d => Storage.normalizeDeal(d)),
                            categories: Array.isArray(data.categories) ? data.categories : Storage.fresh().categories,
                            budget: Number(data.budget) || 0,
                            theme: this.state.theme,
                            compact: this.state.compact,
                            sidebarCollapsed: this.state.sidebarCollapsed
                        };
                        this.persist();
                        this.renderAll();
                        this.toast('Backup importado!');
                    }, 'Importar');
            } catch (e) {
                this.toast('Arquivo inválido. Escolha um backup JSON do CasaCompras.');
            }
            event.target.value = '';
        };
        reader.readAsText(file);
    },

    /* ---------- Tema / densidade / menu ---------- */
    applyTheme() {
        document.documentElement.setAttribute('data-theme', this.state.theme);
        document.getElementById('themeIcon').className = `fas fa-${this.state.theme === 'dark' ? 'sun' : 'moon'}`;
    },

    toggleTheme() {
        this.state.theme = this.state.theme === 'dark' ? 'light' : 'dark';
        this.applyTheme();
        this.persist();
        this.toast(this.state.theme === 'dark' ? 'Modo escuro ativado 🌙' : 'Modo claro ativado ☀️');
    },

    applyCompact() {
        document.documentElement.setAttribute('data-compact', this.state.compact ? 'true' : 'false');
        document.getElementById('compactIcon').className = `fas fa-${this.state.compact ? 'expand' : 'compress'}`;
    },

    toggleCompact() {
        this.state.compact = !this.state.compact;
        this.applyCompact();
        this.persist();
        this.toast(this.state.compact ? 'Modo compacto ativado' : 'Modo compacto desativado');
    },

    applySidebar() {
        document.documentElement.setAttribute('data-sidebar', this.state.sidebarCollapsed ? 'collapsed' : 'expanded');
    },

    toggleSidebar() {
        if (window.innerWidth <= 820) {
            const sidebar = document.getElementById('sidebar');
            const overlay = document.getElementById('sidebarOverlay');
            const open = !sidebar.classList.contains('open');
            sidebar.classList.toggle('open', open);
            overlay.classList.toggle('open', open);
            return;
        }
        this.state.sidebarCollapsed = !this.state.sidebarCollapsed;
        this.applySidebar();
        this.persist();
    },

    /* ---------- Visualizador de foto ---------- */
    openLightbox(src, caption = '') {
        if (!src) return;
        document.getElementById('lightboxImg').src = src;
        document.getElementById('lightboxImg').alt = caption || 'Foto do produto';
        document.getElementById('lightboxCaption').textContent = caption || '';
        document.getElementById('lightbox').classList.add('open');
    },

    closeLightbox() {
        document.getElementById('lightbox').classList.remove('open');
        document.getElementById('lightboxImg').removeAttribute('src');
    },

    /* ---------- Utilidades ---------- */
    toast(message) {
        const el = document.getElementById('toast');
        el.textContent = message;
        el.classList.add('show');
        clearTimeout(this._toastTimer);
        this._toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
    },

    openLink(url) {
        if (!/^https?:\/\//i.test(url)) return;
        if (window.electronAPI?.openExternal) window.electronAPI.openExternal(url);
        else window.open(url, '_blank', 'noopener,noreferrer');
    },

    /* ---------- Eventos ---------- */
    bindEvents() {
        document.querySelectorAll('.nav-link').forEach(link => {
            link.addEventListener('click', e => { e.preventDefault(); this.goTo(link.dataset.section); });
        });

        document.getElementById('btnAddProduct').addEventListener('click', () => this.openProductModal());
        document.getElementById('heroAddBtn').addEventListener('click', () => this.openProductModal());
        document.getElementById('btnAddDeal').addEventListener('click', () => this.openDealModal());
        document.getElementById('closeModalBtn').addEventListener('click', () => this.closeProductModal());
        document.getElementById('cancelModalBtn').addEventListener('click', () => this.closeProductModal());
        document.getElementById('productForm').addEventListener('submit', e => this.saveProduct(e));

        document.getElementById('productModal').addEventListener('click', e => {
            if (e.target.id === 'productModal') this.closeProductModal();
        });

        // Parcelamento no modal
        ['productBought', 'installmentEnabled'].forEach(id => {
            document.getElementById(id).addEventListener('change', () => this.updatePurchaseSection());
        });
        ['productPrice', 'productQty', 'installmentCount'].forEach(id => {
            document.getElementById(id).addEventListener('input', () => {
                if (document.getElementById('installmentEnabled').checked) this.updateInstallmentUI();
            });
        });

        // Foto do produto
        document.getElementById('choosePhotoBtn').addEventListener('click', () => document.getElementById('photoFile').click());
        document.getElementById('photoFile').addEventListener('change', e => {
            const file = e.target.files[0];
            if (!file) return;
            if (file.size > 3 * 1024 * 1024) { this.toast('Escolha uma imagem com menos de 3 MB.'); return; }
            const reader = new FileReader();
            reader.onload = () => { this.photoValue = reader.result; this.updatePhotoPreview(); };
            reader.readAsDataURL(file);
        });
        document.getElementById('usePhotoUrlBtn').addEventListener('click', () => {
            const url = document.getElementById('photoUrlInput').value.trim();
            if (!/^https?:\/\//i.test(url) && !url.startsWith('data:image')) {
                this.toast('Digite uma URL de imagem válida (http://...).'); return;
            }
            this.photoValue = url; this.updatePhotoPreview();
        });
        document.getElementById('removePhotoBtn').addEventListener('click', () => {
            this.photoValue = '';
            document.getElementById('photoUrlInput').value = '';
            document.getElementById('photoFile').value = '';
            this.updatePhotoPreview();
        });

        // Modal de pechincha
        document.getElementById('closeDealModalBtn').addEventListener('click', () => this.closeDealModal());
        document.getElementById('cancelDealModalBtn').addEventListener('click', () => this.closeDealModal());
        document.getElementById('dealForm').addEventListener('submit', e => this.saveDeal(e));
        document.getElementById('dealModal').addEventListener('click', e => {
            if (e.target.id === 'dealModal') this.closeDealModal();
        });
        document.getElementById('chooseDealPhotoBtn').addEventListener('click', () => document.getElementById('dealPhotoFile').click());
        document.getElementById('dealPhotoFile').addEventListener('change', e => {
            const file = e.target.files[0];
            if (!file) return;
            if (file.size > 3 * 1024 * 1024) { this.toast('Escolha uma imagem com menos de 3 MB.'); return; }
            const reader = new FileReader();
            reader.onload = () => { this.dealPhotoValue = reader.result; this.updateDealPhotoPreview(); };
            reader.readAsDataURL(file);
        });
        document.getElementById('useDealPhotoUrlBtn').addEventListener('click', () => {
            const url = document.getElementById('dealPhotoUrl').value.trim();
            if (!/^https?:\/\//i.test(url) && !url.startsWith('data:image')) {
                this.toast('Digite uma URL de imagem válida (http://...).'); return;
            }
            this.dealPhotoValue = url; this.updateDealPhotoPreview();
        });
        document.getElementById('removeDealPhotoBtn').addEventListener('click', () => {
            this.dealPhotoValue = '';
            document.getElementById('dealPhotoUrl').value = '';
            document.getElementById('dealPhotoFile').value = '';
            this.updateDealPhotoPreview();
        });

        // Confirmação
        document.getElementById('confirmModal').addEventListener('click', e => {
            if (e.target.id === 'confirmModal') this.closeConfirm();
        });
        document.getElementById('closeConfirmBtn').addEventListener('click', () => this.closeConfirm());
        document.getElementById('confirmCancelBtn').addEventListener('click', () => this.closeConfirm());
        document.getElementById('confirmOkBtn').addEventListener('click', () => {
            const cb = this.confirmCallback;
            this.closeConfirm();
            if (cb) cb();
        });

        // Filtros
        ['searchInput', 'filterCategory', 'filterStatus', 'filterPriority', 'sortBy'].forEach(id => {
            document.getElementById(id).addEventListener('input', () => this.renderProducts());
        });
        document.getElementById('clearFilters').addEventListener('click', () => {
            ['searchInput', 'filterCategory', 'filterStatus', 'filterPriority'].forEach(id => document.getElementById(id).value = '');
            document.getElementById('sortBy').value = 'manual';
            this.renderProducts();
        });
        this.bindDragReorder();
        ['dealSearch', 'dealSort'].forEach(id => {
            document.getElementById(id).addEventListener('input', () => this.renderDeals());
        });

        // Ações nos cards
        const handleImageClick = (e, selector) => {
            const img = e.target.closest(selector);
            if (img) { this.openLightbox(img.src, img.alt); return true; }
            return false;
        };
        document.getElementById('productsGrid').addEventListener('click', e => {
            if (handleImageClick(e, '.product-image img')) return;
            const btn = e.target.closest('[data-action]');
            if (!btn) return;
            const id = btn.closest('[data-id]')?.dataset.id;
            switch (btn.dataset.action) {
                case 'buy': this.markBought(id); break;
                case 'pay': this.payInstallment(id); break;
                case 'quit': this.liquidate(id); break;
                case 'unbuy': this.unbuyProduct(id); break;
                case 'edit': this.openProductModal(id); break;
                case 'delete': this.deleteProduct(id); break;
                case 'open-link': e.preventDefault(); this.openLink(btn.closest('a').href); break;
            }
        });
        document.getElementById('boughtGrid').addEventListener('click', e => {
            if (handleImageClick(e, '.product-image img')) return;
            const btn = e.target.closest('[data-action]');
            if (!btn) return;
            const id = btn.closest('[data-id]')?.dataset.id;
            if (btn.dataset.action === 'edit') this.openProductModal(id);
            if (btn.dataset.action === 'delete') this.deleteProduct(id);
            if (btn.dataset.action === 'unbuy') this.unbuyProduct(id);
            if (btn.dataset.action === 'update-price') {
                const p = this.getProduct(id);
                const input = btn.closest('[data-id]').querySelector('.current-price-input');
                const value = parseFloat(input.value);
                if (!p || isNaN(value) || value < 0) { this.toast('Informe um preço válido.'); return; }
                p.currentPrice = value;
                this.persist();
                this.renderBought();
                this.toast('Preço atual atualizado!');
            }
        });
        document.getElementById('dealsGrid').addEventListener('click', e => {
            if (handleImageClick(e, '.product-image img')) return;
            const btn = e.target.closest('[data-action]');
            if (!btn) return;
            const id = btn.closest('[data-id]')?.dataset.id;
            if (btn.dataset.action === 'edit') this.openDealModal(id);
            if (btn.dataset.action === 'delete') this.deleteDeal(id);
            if (btn.dataset.action === 'convert') this.convertDeal(id);
            if (btn.dataset.action === 'open-link') { e.preventDefault(); this.openLink(btn.closest('a').href); }
        });
        document.getElementById('recentList').addEventListener('click', e => {
            if (handleImageClick(e, '.recent-thumb img')) return;
        });
        document.getElementById('photoPreview').addEventListener('click', e => {
            if (handleImageClick(e, 'img')) return;
        });
        document.getElementById('dealPhotoPreview').addEventListener('click', e => {
            if (handleImageClick(e, 'img')) return;
        });
        document.getElementById('lightboxClose').addEventListener('click', () => this.closeLightbox());
        document.getElementById('lightbox').addEventListener('click', e => {
            if (e.target.id === 'lightbox' || e.target.id === 'lightboxImg') this.closeLightbox();
        });

        // Configurações
        document.getElementById('saveBudget').addEventListener('click', () => this.saveBudget());
        document.getElementById('addCategoryBtn').addEventListener('click', () => this.addCategory());
        document.getElementById('newCategoryInput').addEventListener('keydown', e => {
            if (e.key === 'Enter') this.addCategory();
        });
        document.getElementById('categoryList').addEventListener('click', e => {
            const btn = e.target.closest('[data-cat-index]');
            if (btn) this.removeCategory(Number(btn.dataset.catIndex));
        });
        document.getElementById('importFile').addEventListener('change', e => this.importData(e));

        document.getElementById('syncCreateBtn').addEventListener('click', () => this.openSyncModal('create'));
        document.getElementById('syncJoinBtn').addEventListener('click', () => this.openSyncModal('join'));
        document.getElementById('closeSyncModalBtn').addEventListener('click', () => this.closeSyncModal());
        document.getElementById('cancelSyncModalBtn').addEventListener('click', () => this.closeSyncModal());
        document.getElementById('syncForm').addEventListener('submit', e => this.saveSyncConfig(e));
        document.getElementById('syncModal').addEventListener('click', e => {
            if (e.target.id === 'syncModal') this.closeSyncModal();
        });
        document.getElementById('syncMode').addEventListener('change', e => {
            document.getElementById('syncCodeGroup').style.display = e.target.value === 'join' ? 'block' : 'none';
        });
        document.getElementById('syncTestBtn').addEventListener('click', () => this.testConnection());
        document.getElementById('syncCopyBtn').addEventListener('click', () => this.copySyncCode());
        document.getElementById('syncDisconnectBtn').addEventListener('click', () => this.disconnectSync());
        document.getElementById('syncInviteBtn').addEventListener('click', () => this.createInvite());
        document.getElementById('saveProfileNameBtn').addEventListener('click', () => this.saveProfileName());

        document.getElementById('closeInviteModalBtn').addEventListener('click', () => {
            document.getElementById('inviteModal').classList.remove('open');
        });
        document.getElementById('acceptInviteBtn').addEventListener('click', () => this.acceptInvite());
        document.getElementById('declineInviteBtn').addEventListener('click', () => this.declineInvite());
        document.getElementById('closeInviteLinkBtn').addEventListener('click', () => {
            document.getElementById('inviteLinkModal').classList.remove('open');
        });
        document.getElementById('doneInviteLinkBtn').addEventListener('click', () => {
            document.getElementById('inviteLinkModal').classList.remove('open');
        });
        document.getElementById('selectInviteLinkBtn').addEventListener('click', () => this.copyInviteLink());

        document.getElementById('checkUpdatesBtn').addEventListener('click', async () => {
            const info = await Updater.checkNow();
            this.renderSettings();
            this.toast(info ? `Versão ${info.version} disponível.` : `Você já está na versão mais recente (${Updater.VERSION}).`);
        });
        document.getElementById('updateDownloadBtn').addEventListener('click', () => Updater.download());
        document.getElementById('updateDismissBtn').addEventListener('click', () => Updater.dismiss());

        document.getElementById('themeToggle').addEventListener('click', () => this.toggleTheme());
        document.getElementById('themeToggleSettings').addEventListener('click', () => this.toggleTheme());
        document.getElementById('compactToggle').addEventListener('click', () => this.toggleCompact());
        document.getElementById('compactToggleSettings').addEventListener('click', () => this.toggleCompact());

        document.getElementById('mobileMenuBtn').addEventListener('click', () => this.toggleSidebar());
        document.getElementById('sidebarOverlay').addEventListener('click', () => {
            document.getElementById('sidebar').classList.remove('open');
            document.getElementById('sidebarOverlay').classList.remove('open');
        });

        document.addEventListener('keydown', e => {
            if (e.target instanceof Element && e.target.matches('input, textarea, select')) return;
            const key = e.key.toLowerCase();
            if (key === 'n') {
                if (this.currentSection === 'deals') this.openDealModal();
                else if (this.currentSection === 'dashboard' || this.currentSection === 'products') this.openProductModal();
            }
            if (key === 't') this.toggleTheme();
            if (key === 'c') this.toggleCompact();
            if (e.key === 'Escape') {
                if (document.getElementById('lightbox').classList.contains('open')) { this.closeLightbox(); return; }
                if (document.getElementById('productModal').classList.contains('open')) this.closeProductModal();
                if (document.getElementById('dealModal').classList.contains('open')) this.closeDealModal();
                if (document.getElementById('syncModal').classList.contains('open')) this.closeSyncModal();
                if (document.getElementById('inviteModal').classList.contains('open')) document.getElementById('inviteModal').classList.remove('open');
                if (document.getElementById('inviteLinkModal').classList.contains('open')) document.getElementById('inviteLinkModal').classList.remove('open');
                if (document.getElementById('confirmModal').classList.contains('open')) this.closeConfirm();
            }
        });
    }
};

document.addEventListener('DOMContentLoaded', () => App.init());
