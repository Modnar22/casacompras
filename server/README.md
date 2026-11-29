# Servidor de sincronização

Servidor mínimo para compartilhar o quadro entre **duas pessoas**, com código de convite e senha. Não usa dependências externas.

## Rodar localmente

```bash
node server/server.js
```

Porta padrão: `3000` (configure com `PORT=4000 node server/server.js`).

No app, abra **Configurações → Sincronização → Criar quadro**, informe a URL `http://localhost:3000` e uma senha. A primeira pessoa recebe um código de 6 caracteres e o compartilha com a outra. A segunda escolhe **Entrar com convite**, informa URL, código e a mesma senha.

## Expor para os celulares

O servidor precisa estar acessível pela mesma URL dos dois dispositivos. Opções:

- **LAN**: use o IP da máquina (`http://192.168.x.x:3000`) e libere a porta no firewall.
- **VPS**: rode com `PORT=3000 node server/server.js` atrás de um domínio com HTTPS.
- **Túnel**: `cloudflared tunnel --url http://localhost:3000` e use a URL gerada.

> Em produção use **HTTPS**, pois a senha e os dados trafegam pela rede.

## API

| Rota | Descrição |
|---|---|
| `POST /api/boards` | Cria quadro (`{ password }`) → `{ code, token }` |
| `POST /api/boards/join` | Entra com convite (`{ code, password }`) → `{ code, token }` |
| `GET /api/state?code=&token=` | Retorna `{ revision, state, updatedAt }` |
| `POST /api/state?code=&token=` | Salva `{ state, baseRevision }` → `{ revision }` (409 se houve mudança concorrente) |
| `POST /api/invites?code=&token=` | Cria convite (`{ name }`) → `{ id }` (válido 7 dias) |
| `GET /api/invites/:id` | Dados do convite para exibir "X te convidou..." |
| `POST /api/invites/:id/accept` | Aceita e retorna `{ code, token }` para entrar no quadro |
| `POST /api/invites/:id/decline` | Recusa o convite |

O link gerado pelo app aponta para o GitHub Pages com `?invite=<id>&server=<url do servidor>`. No APK, um deep link (`https://modnar22.github.io/casacompras/...`) abre o app e dispara a tela de convite.

## Dados

Os quadros ficam em `server/data/boards.json`, **gerado em tempo de execução e ignorado pelo Git**. Senhas são armazenadas apenas como hash SHA-256 com salt; tokens de acesso são aleatórios. Cada quadro aceita no máximo 2 membros.
