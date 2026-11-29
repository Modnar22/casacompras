/* ========================================
   CasaCompras - servidor de quadros compartilhados
   Sem dependências externas (apenas Node.js).
   Cada quadro aceita até 2 participantes.
   ======================================== */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 3000;
const DATA_FILE = path.join(__dirname, 'data', 'boards.json');
const MAX_BODY = 20 * 1024 * 1024; // fotos em base64

function loadBoards() {
    try {
        return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    } catch (e) {
        return {};
    }
}

function saveBoards(boards) {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(boards, null, 2));
}

function hashPassword(password, salt) {
    return crypto.createHash('sha256').update(salt + ':' + password).digest('hex');
}

function newCode(boards) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code;
    do {
        code = Array.from(crypto.randomBytes(6), b => chars[b % chars.length]).join('');
    } while (boards[code]);
    return code;
}

function send(res, status, obj) {
    res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
    });
    res.end(JSON.stringify(obj));
}

function readBody(req) {
    return new Promise((resolve, reject) => {
        let data = '';
        req.on('data', chunk => {
            data += chunk;
            if (data.length > MAX_BODY) reject(new Error('Dados muito grandes'));
        });
        req.on('end', () => {
            try {
                resolve(data ? JSON.parse(data) : {});
            } catch (e) {
                reject(new Error('JSON inválido'));
            }
        });
    });
}

const server = http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') return send(res, 204, {});

    const url = new URL(req.url, 'http://localhost');

    try {
        // Criar quadro (primeira pessoa)
        if (req.method === 'POST' && url.pathname === '/api/boards') {
            const body = await readBody(req);
            const password = String(body.password || '');
            if (password.length < 4) return send(res, 400, { error: 'A senha deve ter pelo menos 4 caracteres.' });
            const boards = loadBoards();
            const code = newCode(boards);
            const salt = crypto.randomBytes(16).toString('hex');
            const token = crypto.randomBytes(24).toString('hex');
            boards[code] = {
                code,
                salt,
                hash: hashPassword(password, salt),
                members: [token],
                revision: 0,
                state: {},
                createdAt: Date.now(),
                updatedAt: Date.now()
            };
            saveBoards(boards);
            return send(res, 200, { code, token });
        }

        // Entrar no quadro (segunda pessoa)
        if (req.method === 'POST' && url.pathname === '/api/boards/join') {
            const body = await readBody(req);
            const code = String(body.code || '').toUpperCase().trim();
            const boards = loadBoards();
            const board = boards[code];
            if (!board) return send(res, 404, { error: 'Quadro não encontrado. Confira o código.' });
            if (hashPassword(String(body.password || ''), board.salt) !== board.hash) {
                return send(res, 401, { error: 'Senha incorreta.' });
            }
            if (board.members.length >= 2) {
                return send(res, 403, { error: 'Este quadro já tem 2 participantes.' });
            }
            const token = crypto.randomBytes(24).toString('hex');
            board.members.push(token);
            board.updatedAt = Date.now();
            saveBoards(boards);
            return send(res, 200, { code, token });
        }

        // Convites (públicos pelo id, pelo prazo de 7 dias)
        const inviteMatch = url.pathname.match(/^\/api\/invites\/([A-Za-z0-9]+)(\/(accept|decline))?$/);
        if (inviteMatch) {
            const inviteId = inviteMatch[1];
            const action = inviteMatch[3];
            const all = loadBoards();
            const found = Object.values(all).find(b => b.invites && b.invites[inviteId]);
            if (!found) return send(res, 404, { error: 'Convite não encontrado ou expirado.' });
            const invite = found.invites[inviteId];

            if (req.method === 'GET' && !action) {
                if (invite.status !== 'pending' || invite.expiresAt < Date.now()) {
                    return send(res, 410, { error: 'Este convite não está mais disponível.', status: invite.status });
                }
                return send(res, 200, {
                    id: invite.id,
                    inviterName: invite.inviterName,
                    boardCode: invite.boardCode,
                    status: invite.status,
                    expiresAt: invite.expiresAt
                });
            }

            if (req.method === 'POST' && action === 'accept') {
                if (invite.status !== 'pending' || invite.expiresAt < Date.now()) {
                    return send(res, 410, { error: 'Este convite expirou ou já foi usado.' });
                }
                if (found.members.length >= 2) {
                    return send(res, 403, { error: 'Este quadro já tem 2 participantes.' });
                }
                const token = crypto.randomBytes(24).toString('hex');
                found.members.push(token);
                invite.status = 'accepted';
                found.updatedAt = Date.now();
                saveBoards(all);
                return send(res, 200, { code: found.code, token });
            }

            if (req.method === 'POST' && action === 'decline') {
                invite.status = 'declined';
                saveBoards(all);
                return send(res, 200, { ok: true });
            }
        }

        // Criar convite (somente membro do quadro)
        if (req.method === 'POST' && url.pathname === '/api/invites') {
            const body = await readBody(req);
            const code = String(url.searchParams.get('code') || '').toUpperCase();
            const token = String(url.searchParams.get('token') || '');
            const boards = loadBoards();
            const board = boards[code];
            if (!board || !token || !board.members.includes(token)) {
                return send(res, 401, { error: 'Acesso negado.' });
            }
            if (board.members.length >= 2) {
                return send(res, 403, { error: 'Este quadro já tem 2 participantes.' });
            }
            const id = crypto.randomBytes(12).toString('hex');
            if (!board.invites) board.invites = {};
            board.invites[id] = {
                id,
                boardCode: code,
                inviterName: String(body.name || 'Alguém').slice(0, 60),
                status: 'pending',
                createdAt: Date.now(),
                expiresAt: Date.now() + 7 * 24 * 3600 * 1000
            };
            saveBoards(boards);
            return send(res, 200, { id });
        }

        // Autenticação por código + token
        const code = String(url.searchParams.get('code') || '').toUpperCase();
        const token = String(url.searchParams.get('token') || '');
        const boards = loadBoards();
        const board = boards[code];
        if (!board || !token || !board.members.includes(token)) {
            return send(res, 401, { error: 'Acesso negado.' });
        }

        // Ler estado
        if (req.method === 'GET' && url.pathname === '/api/state') {
            return send(res, 200, {
                revision: board.revision,
                state: board.state,
                updatedAt: board.updatedAt
            });
        }

        // Salvar estado (concorrência: última revisão vence)
        if (req.method === 'POST' && url.pathname === '/api/state') {
            const body = await readBody(req);
            if (!body.state || typeof body.state !== 'object') {
                return send(res, 400, { error: 'Estado inválido.' });
            }
            if (Number(body.baseRevision) !== board.revision) {
                return send(res, 409, {
                    error: 'Outra pessoa atualizou o quadro. Sincronizando...',
                    revision: board.revision,
                    state: board.state
                });
            }
            const current = boards[code];
            current.state = body.state;
            current.revision += 1;
            current.updatedAt = Date.now();
            saveBoards(boards);
            return send(res, 200, { revision: current.revision });
        }

        return send(res, 404, { error: 'Rota não encontrada.' });
    } catch (e) {
        return send(res, 400, { error: e.message || 'Erro inesperado.' });
    }
});

server.listen(PORT, () => {
    console.log(`CasaCompras Sync rodando em http://localhost:${PORT}`);
    console.log(`Dados dos quadros: ${DATA_FILE}`);
});
