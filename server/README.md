# Servidor de sincronização local

Servidor **Python puro** (sem `pip install`) para compartilhar o quadro entre até **3 dispositivos** **apenas na rede local**. Nada é enviado para a internet ou para o GitHub.

## Rodar

```bash
python server/server.py
# escolha um IP/porta específicos:
python server/server.py --host 192.168.1.10 --port 3000
# HTTPS opcional (celular precisa confiar no certificado):
python server/server.py --cert cert.pem --key key.pem
```

Use a URL `http://<ip-da-maquina>:3000` no app (Configurações → Sincronização). Os dois celulares precisam estar na mesma rede.

## Convite

O primeiro usuário cria o quadro e clica em **Convidar alguém**. O app gera um link `casacompras://invite?id=<id>&server=<url>`. Ao abrir no segundo celular, o APK abre e mostra **"X te convidou..."** com Aceitar/Recusar. O convite expira em 7 dias e serve para uma pessoa.

## API

| Rota | Descrição |
|---|---|
| `POST /api/boards` | Cria quadro (`{ password }`) → `{ code, token }` |
| `POST /api/boards/join` | Entra com código+senha → `{ code, token }` |
| `POST /api/invites?code=&token=` | Cria convite (`{ name }`) → `{ id }` |
| `GET /api/invites/:id` | Dados do convite |
| `POST /api/invites/:id/accept` | Aceita → `{ code, token }` |
| `POST /api/invites/:id/decline` | Recusa |
| `GET /api/state?code=&token=` | `{ revision, state, updatedAt }` |
| `POST /api/state?code=&token=` | Salva `{ state, baseRevision }`; 409 se houve mudança concorrente |

## Segurança e privacidade

- Acesso só com **token de membro**; no máximo 3 dispositivos por quadro.
- Senha armazenada como **SHA-256 com salt**, nunca em texto puro.
- Limite de 12 tentativas falhas por IP em 60s (resposta 429) e limite de 20 MB por requisição.
- Dados em `server/data/boards.json`, **ignorado pelo Git**.
- Por padrão escuta em `0.0.0.0` para ser alcançável na LAN. Não abra essa porta no roteador se quiser manter o acesso restrito à sua casa.
- Para testar: `python server/smoke_test.py`.

## Offline

O app salva tudo localmente primeiro. Se o servidor estiver fora do ar, as alterações ficam na fila e são enviadas assim que a conexão com a rede local volta (a cada 3s o app tenta novamente).
