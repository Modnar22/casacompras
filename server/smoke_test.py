#!/usr/bin/env python3
"""Teste rapido do servidor: python server/smoke_test.py"""
import json
import os
import urllib.request
import urllib.error

BASE = os.environ.get('SYNC_URL', 'http://127.0.0.1:3000')


def request(path, body=None, method=None):
    data = None
    headers = {}
    if body is not None:
        data = json.dumps(body).encode('utf-8')
        headers['Content-Type'] = 'application/json'
    req = urllib.request.Request(BASE + path, data=data, headers=headers,
                                 method=method or ('POST' if data else 'GET'))
    try:
        with urllib.request.urlopen(req, timeout=10) as res:
            return res.status, json.loads(res.read().decode('utf-8'))
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode('utf-8'))


status, owner = request('/api/boards', {'password': 'senha123'})
print('Criar quadro:', status, owner.get('code'))
code = owner['code']

status, member = request('/api/boards/join', {'code': code, 'password': 'senha123'})
print('Convidado entra:', status)

status, err = request('/api/boards/join', {'code': code, 'password': 'errada'})
print('Senha errada:', status, err.get('error'))

status, member2 = request('/api/boards/join', {'code': code, 'password': 'senha123'})
print('Terceiro dispositivo:', status)

status, err = request('/api/boards/join', {'code': code, 'password': 'senha123'})
print('Quarto dispositivo (bloqueado):', status, err.get('error'))

state = {'products': [{'id': 'x', 'name': 'Teste'}], 'deals': [], 'budget': 100}
status, res = request(f'/api/state?code={code}&token={owner["token"]}',
                      {'state': state, 'baseRevision': 0})
print('Salvar estado:', status, 'revisao', res.get('revision'))

status, pulled = request(f'/api/state?code={code}&token={member["token"]}')
print('Ler do outro dispositivo:', status, 'revisao', pulled.get('revision'),
      'produtos', len(pulled.get('state', {}).get('products', [])))

status, _ = request(f'/api/state?code={code}&token={member["token"]}',
                    {'state': state, 'baseRevision': 0})
print('Conflito (revisao antiga):', status)

status, invite = request(f'/api/invites?code={code}&token={owner["token"]}', {'name': 'Ana'})
print('Convite em quadro cheio:', status, invite.get('error'))

status, owner2 = request('/api/boards', {'password': 'senha123'})
status, invite = request(f'/api/invites?code={owner2["code"]}&token={owner2["token"]}', {'name': 'Ana'})
print('Criar convite:', status, bool(invite.get('id')))

status, detail = request('/api/invites/' + invite['id'])
print('Ver convite:', status, detail.get('inviterName'))

status, _ = request('/api/invites/' + invite['id'] + '/decline', {}, method='POST')
print('Recusar:', status)

status, _ = request('/api/invites/' + invite['id'])
print('Apos recusa:', status)
