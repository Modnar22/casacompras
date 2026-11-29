/* Teste rápido do servidor de sincronização: node server/smoke-test.js */
const BASE = process.env.SYNC_URL || 'http://127.0.0.1:3000';

async function request(path, options = {}) {
    const res = await fetch(BASE + path, options);
    const data = await res.json();
    return { status: res.status, data };
}

function post(path, body) {
    return request(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });
}

(async () => {
    const a = await post('/api/boards', { password: 'senha123' });
    console.log('Criar quadro:', a.status, a.data.code);
    const code = a.data.code;

    const b = await post('/api/boards/join', { code, password: 'senha123' });
    console.log('Entrar com convite:', b.status, b.data.code ? 'ok' : b.data.error);

    const wrong = await post('/api/boards/join', { code, password: 'errada' });
    console.log('Senha errada:', wrong.status, wrong.data.error);

    const full = await post('/api/boards/join', { code, password: 'senha123' });
    console.log('Terceira pessoa:', full.status, full.data.error);

    const state = { products: [{ id: 'x', name: 'Teste' }], deals: [], budget: 100 };
    const push = await post(`/api/state?code=${code}&token=${a.data.token}`, { state, baseRevision: 0 });
    console.log('Salvar estado:', push.status, 'revisão', push.data.revision);

    const pull = await request(`/api/state?code=${code}&token=${b.data.token}`);
    console.log('Ler do outro dispositivo:', pull.status, 'revisão', pull.data.revision,
        'produtos', pull.data.state.products?.length);

    const conflict = await post(`/api/state?code=${code}&token=${b.data.token}`, { state, baseRevision: 0 });
    console.log('Conflito (revisão antiga):', conflict.status);

    // Convite precisa de um quadro com apenas 1 membro
    const owner = await post('/api/boards', { password: 'senha123' });
    const invite = await post(`/api/invites?code=${owner.data.code}&token=${owner.data.token}`, { name: 'Mateus' });
    console.log('Criar convite:', invite.status, invite.data.id ? 'ok' : invite.data.error);
    const detail = await request(`/api/invites/${invite.data.id}`);
    console.log('Ver convite:', detail.status, detail.data.inviterName, detail.data.boardCode);
    const declined = await post(`/api/invites/${invite.data.id}/decline`);
    console.log('Recusar convite:', declined.status);
    const afterDecline = await request(`/api/invites/${invite.data.id}`);
    console.log('Convite recusado:', afterDecline.status);
})().catch(e => { console.error(e); process.exit(1); });
