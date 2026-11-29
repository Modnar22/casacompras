#!/usr/bin/env python3
"""CasaCompras Sync - servidor local (Python puro, sem dependências).

Roda apenas na rede local. Cada quadro aceita no máximo 3 dispositivos.
Dados ficam em server/data/boards.json e nao sao versionados.

Uso:
    python server/server.py
    python server/server.py --host 192.168.1.10 --port 3000
    python server/server.py --cert cert.pem --key key.pem   (HTTPS opcional)
"""
import argparse
import hashlib
import json
import os
import re
import secrets
import ssl
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_FILE = os.path.join(BASE_DIR, 'data', 'boards.json')
MAX_BODY = 20 * 1024 * 1024
MAX_MEMBERS = 3
CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
INVITE_TTL = 7 * 24 * 3600 * 1000

failed_attempts = {}


def load_boards():
    try:
        with open(DATA_FILE, 'r', encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def save_boards(boards):
    os.makedirs(os.path.dirname(DATA_FILE), exist_ok=True)
    tmp = DATA_FILE + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(boards, f, ensure_ascii=False, indent=2)
    os.replace(tmp, DATA_FILE)


def password_hash(password, salt):
    return hashlib.sha256((salt + ':' + password).encode('utf-8')).hexdigest()


def new_code(boards):
    while True:
        code = ''.join(secrets.choice(CODE_CHARS) for _ in range(6))
        if code not in boards:
            return code


def token():
    return secrets.token_hex(24)


def too_many_failures(handler):
    ip = handler.client_address[0]
    now = time.time()
    hits = [t for t in failed_attempts.get(ip, []) if now - t < 60]
    failed_attempts[ip] = hits
    return len(hits) >= 12


def register_failure(handler):
    ip = handler.client_address[0]
    failed_attempts.setdefault(ip, []).append(time.time())


class Handler(BaseHTTPRequestHandler):
    server_version = 'CasaComprasSync/1.0'

    def log_message(self, fmt, *args):
        print('[sync] ' + (fmt % args), flush=True)

    def send_json(self, status, obj):
        body = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        length = int(self.headers.get('Content-Length', '0') or '0')
        if length <= 0:
            return {}
        if length > MAX_BODY:
            raise ValueError('Dados muito grandes')
        raw = self.rfile.read(length)
        return json.loads(raw.decode('utf-8'))

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Content-Length', '0')
        self.end_headers()

    def do_GET(self):
        self.route('GET')

    def do_POST(self):
        self.route('POST')

    def route(self, method):
        parsed = urlparse(self.path)
        path = parsed.path.rstrip('/') or '/'
        query = parse_qs(parsed.query, keep_blank_values=True)
        qget = lambda k, d='': (query.get(k) or [d])[0]

        try:
            if too_many_failures(self):
                return self.send_json(429, {'error': 'Muitas tentativas. Aguarde um minuto.'})

            if method == 'GET' and path == '/':
                return self.send_json(200, {'app': 'CasaCompras Sync', 'ok': True})

            # Criar quadro
            if method == 'POST' and path == '/api/boards':
                body = self.read_json()
                password = str(body.get('password', ''))
                if len(password) < 4:
                    return self.send_json(400, {'error': 'A senha deve ter pelo menos 4 caracteres.'})
                boards = load_boards()
                code = new_code(boards)
                salt = secrets.token_hex(16)
                owner_token = token()
                boards[code] = {
                    'code': code,
                    'salt': salt,
                    'hash': password_hash(password, salt),
                    'members': [owner_token],
                    'invites': {},
                    'revision': 0,
                    'state': {},
                    'createdAt': int(time.time() * 1000),
                    'updatedAt': int(time.time() * 1000)
                }
                save_boards(boards)
                return self.send_json(200, {'code': code, 'token': owner_token})

            # Entrar com convite por codigo + senha
            if method == 'POST' and path == '/api/boards/join':
                body = self.read_json()
                code = str(body.get('code', '')).upper().strip()
                boards = load_boards()
                board = boards.get(code)
                if not board:
                    register_failure(self)
                    return self.send_json(404, {'error': 'Quadro nao encontrado.'})
                if password_hash(str(body.get('password', '')), board['salt']) != board['hash']:
                    register_failure(self)
                    return self.send_json(401, {'error': 'Senha incorreta.'})
                if len(board.get('members', [])) >= MAX_MEMBERS:
                    return self.send_json(403, {'error': f'Este quadro ja tem {MAX_MEMBERS} participantes.'})
                member_token = token()
                board.setdefault('members', []).append(member_token)
                board['updatedAt'] = int(time.time() * 1000)
                save_boards(boards)
                return self.send_json(200, {'code': code, 'token': member_token})

            # Convites
            invite_match = re.match(r'^/api/invites/([A-Za-z0-9]+)(?:/(accept|decline))?$', path)
            if invite_match:
                invite_id = invite_match.group(1)
                action = invite_match.group(2)
                boards = load_boards()
                found = next((b for b in boards.values() if invite_id in b.get('invites', {})), None)
                if not found:
                    return self.send_json(404, {'error': 'Convite nao encontrado.'})
                invite = found['invites'][invite_id]

                if method == 'GET' and not action:
                    now = int(time.time() * 1000)
                    if invite['status'] != 'pending' or invite.get('expiresAt', 0) < now:
                        return self.send_json(410, {'error': 'Este convite expirou ou ja foi usado.', 'status': invite['status']})
                    return self.send_json(200, {
                        'id': invite['id'],
                        'inviterName': invite['inviterName'],
                        'boardCode': invite['boardCode'],
                        'status': invite['status'],
                        'expiresAt': invite['expiresAt']
                    })

                if method == 'POST' and action == 'accept':
                    if invite['status'] != 'pending' or invite.get('expiresAt', 0) < int(time.time() * 1000):
                        return self.send_json(410, {'error': 'Este convite expirou ou ja foi usado.'})
                    if len(found.get('members', [])) >= MAX_MEMBERS:
                        return self.send_json(403, {'error': f'Este quadro ja tem {MAX_MEMBERS} participantes.'})
                    member_token = token()
                    found.setdefault('members', []).append(member_token)
                    invite['status'] = 'accepted'
                    found['updatedAt'] = int(time.time() * 1000)
                    save_boards(boards)
                    return self.send_json(200, {'code': found['code'], 'token': member_token})

                if method == 'POST' and action == 'decline':
                    invite['status'] = 'declined'
                    save_boards(boards)
                    return self.send_json(200, {'ok': True})

            # Criar convite (membro autenticado)
            if method == 'POST' and path == '/api/invites':
                body = self.read_json()
                code = qget('code').upper()
                member_token = qget('token')
                boards = load_boards()
                board = boards.get(code)
                if not board or not member_token or member_token not in board.get('members', []):
                    register_failure(self)
                    return self.send_json(401, {'error': 'Acesso negado.'})
                if len(board.get('members', [])) >= MAX_MEMBERS:
                    return self.send_json(403, {'error': f'Este quadro ja tem {MAX_MEMBERS} participantes.'})
                invite_id = secrets.token_hex(12)
                board.setdefault('invites', {})[invite_id] = {
                    'id': invite_id,
                    'boardCode': code,
                    'inviterName': str(body.get('name', 'Alguem'))[:60],
                    'status': 'pending',
                    'createdAt': int(time.time() * 1000),
                    'expiresAt': int(time.time() * 1000) + INVITE_TTL
                }
                save_boards(boards)
                return self.send_json(200, {'id': invite_id})

            # Estado do quadro (autenticado por codigo + token)
            code = qget('code').upper()
            member_token = qget('token')
            boards = load_boards()
            board = boards.get(code)
            if not board or not member_token or member_token not in board.get('members', []):
                register_failure(self)
                return self.send_json(401, {'error': 'Acesso negado.'})

            if method == 'GET' and path == '/api/state':
                return self.send_json(200, {
                    'revision': board.get('revision', 0),
                    'state': board.get('state', {}),
                    'updatedAt': board.get('updatedAt', 0)
                })

            if method == 'POST' and path == '/api/state':
                body = self.read_json()
                state = body.get('state')
                if not isinstance(state, dict):
                    return self.send_json(400, {'error': 'Estado invalido.'})
                if int(body.get('baseRevision', -1)) != board.get('revision', 0):
                    return self.send_json(409, {
                        'error': 'Outra pessoa atualizou o quadro.',
                        'revision': board.get('revision', 0),
                        'state': board.get('state', {})
                    })
                boards[code]['state'] = state
                boards[code]['revision'] = board.get('revision', 0) + 1
                boards[code]['updatedAt'] = int(time.time() * 1000)
                save_boards(boards)
                return self.send_json(200, {'revision': boards[code]['revision']})

            return self.send_json(404, {'error': 'Rota nao encontrada.'})

        except ValueError as e:
            return self.send_json(400, {'error': str(e)})
        except Exception as e:
            return self.send_json(500, {'error': 'Erro interno: ' + str(e)})


def main():
    parser = argparse.ArgumentParser(description='Servidor local do CasaCompras Sync')
    parser.add_argument('--host', default='0.0.0.0', help='IP de escuta (padrao: todos da rede local)')
    parser.add_argument('--port', type=int, default=3000, help='Porta (padrao: 3000)')
    parser.add_argument('--cert', help='Certificado TLS (opcional)')
    parser.add_argument('--key', help='Chave TLS (opcional)')
    args = parser.parse_args()

    server = ThreadingHTTPServer((args.host, args.port), Handler)
    if args.cert and args.key:
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain(args.cert, args.key)
        server.socket = context.wrap_socket(server.socket, server_side=True)
        scheme = 'https'
    else:
        scheme = 'http'

    print(f'CasaCompras Sync em {scheme}://{args.host}:{args.port}', flush=True)
    print(f'Dados: {DATA_FILE}', flush=True)
    print('Acesso restrito a tokens de membros do quadro. Nao exponha a internet.', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('\nEncerrado.', flush=True)
        server.server_close()


if __name__ == '__main__':
    main()
