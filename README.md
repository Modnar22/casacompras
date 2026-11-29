# CasaCompras 🧺

Planejador de compras para casa com lista, valores, fotos, links, parcelas, histórico de preços, pechinchas e sincronização **apenas na sua rede local**.

## Instalação

| Plataforma | Como |
|---|---|
| **Android (APK)** | Baixe o APK assinado na [Release mais recente](https://github.com/Modnar22/casacompras/releases) e instale no celular (permitir fontes desconhecidas). Não pedimos permissão para instalar outros apps. |
| **Navegador** | Abra `index.html` em um navegador moderno. |
| **Windows/macOS/Linux** | `npm install && npm start` (Electron). |

## Funcionalidades

- **Minha Lista**: preço, quantidade, categoria, prioridade, link, foto, busca, filtros e reordenação por arrastar.
- **Parcelas**: marque as pagas; o total planejado e o orçamento são reduzidos imediatamente. Ao quitar, o item vai para **Comprados** com valor pago e data, permitindo comparar com o preço atual.
- **Pechinchas**: promoções salvas para pesquisar depois, com botão para mover à lista.
- **Trabalho offline**: o app funciona sem internet; alterações feitas na rua ficam salvas no dispositivo e são enviadas automaticamente quando ele volta à rede do servidor.
- **Convite privado**: link `casacompras://invite?...` que abre o app com a mensagem **"X te convidou..."** e botões **Aceitar/Recusar**.
- **Atualização do APK**: verifica a versão publicada no GitHub e mostra botão com tamanho e barra de progresso. O download usa o `DownloadManager` do Android; quando termina, basta tocar na notificação para instalar. Sem permissão de "instalar apps desconhecidos".
- Tema claro/escuro, modo compacto, backup JSON e atalhos de teclado.

## Sincronização (servidor Python local)

Os dados **não** ficam no GitHub. Eles trafegam apenas na sua rede local, entre o servidor e os dois celulares conectados a ela.

No Windows, dê duplo clique em **`servidor.bat`** — ele mostra a URL correta e já inicia o servidor na porta 3000.

Ou pela linha de comando:

```bash
python server/server.py
# ou: npm run sync:server
# IP da sua máquina na rede, ex.: --host 192.168.1.10 --port 3000
```

Os quadros ficam salvos em **`server/data/boards.json`** (pasta ignorada pelo Git). Enquanto o celular estiver fora dessa rede, ele guarda as alterações localmente e as envia/baixa assim que reconectar.

No primeiro celular: **Configurações → Sincronização → Criar quadro**, informando a URL `http://192.168.1.10:3000`. Depois use **Convidar alguém**; o link gerado abre o app no segundo celular, que aceita o convite sem digitar senha.

- Máximo de **3 dispositivos** por quadro (dois celulares + desktop); senha com hash SHA-256 + salt; tokens aleatórios.
- Limite de tentativas falhas por IP e limite de tamanho de requisição.
- O servidor escuta na rede local por padrão. **Não faça port forwarding** se quiser manter o acesso restrito.
- Opcional: `--cert cert.pem --key key.pem` para HTTPS (o celular precisa confiar no certificado).
- Detalhes da API em `server/README.md`.

> Se os celulares estiverem fora de casa, o app continua funcionando normalmente. Ao reconectar ao Wi-Fi da rede do servidor, as alterações pendentes sobem e as alterações da outra pessoa baixam automaticamente.

Se aparecer **"failed to fetch"** ao criar/entrar no quadro no Android, use a v2.4.0 ou superior: versões anteriores rodavam o WebView em HTTPS e o navegador bloqueava o acesso ao `http://IP:3000` da rede local (*mixed content*).

Diagnóstico rápido:
1. No celular, abra `http://IP:3000/` no navegador. Deve aparecer `{"app":"CasaCompras Sync","ok":true}`. Se não aparecer, o problema é rede/firewall do PC (libere a porta 3000 no Firewall do Windows para Python).
2. No app, abra `Configurações → Sincronização` e use o botão **Testar** ao lado da URL — ele diz se o servidor está acessível.
3. Se você recebeu um link de convite, pode **colar o link inteiro** no campo "Código do quadro" ao escolher "Entrar com convite".

Em `Configurações → Versão` você vê a versão instalada e a disponível e pode forçar a verificação.

### Migrando os dados do app desktop para o celular

O desktop e o celular têm armazenamentos separados. Para levar o que já foi lançado no desktop:

1. No **desktop**: `Configurações → Backup → Exportar JSON`. Guarde o arquivo.
2. No **celular**, conectado à rede do servidor: `Configurações → Sincronização → Criar quadro`, informando a URL do servidor (`http://IP:3000`). Ao criar, os dados atuais já são enviados ao servidor.
3. Ainda no celular: `Configurações → Backup → Importar JSON` e escolha o arquivo do desktop. A importação **substitui** o que estiver no celular e envia os dados ao quadro automaticamente.
4. Use `Convidar alguém` para a outra pessoa entrar no mesmo quadro.

Você pode usar as 3 vagas: **celular 1, celular 2 e desktop**. Para isso, entre no quadro também no app desktop usando o código e a senha (`Configurações → Sincronização → Entrar com convite`). Assim o desktop passa a sincronizar ao vivo com os celulares.

## Gerar o APK

Requer Android Studio com SDK e JDK 17 (o Gradle do Capacitor 6 não aceita o JDK 25 das versões recentes do Android Studio).

```bash
npm install
npm run build:web
npx cap sync android
cd android && gradlew.bat assembleDebug
```

O APK fica em `android/app/build/outputs/apk/debug/app-debug.apk` (cópia em `apk/`).

## Estrutura

```
CasaCompras/
├── index.html / css / js      Interface e lógica
├── js/sync.js                 Fila offline + quadro local
├── js/updater.js              Atualização do APK
├── server/server.py           Servidor Python sem dependências
├── android/                   Projeto Capacitor (APK)
├── apk/                       APK gerado
├── servidor.bat               Inicia o servidor local no Windows
├── scripts/                   Copia web para www/ e gera ícones
└── main.js / preload.js       Electron
```

## Privacidade

Os dados locais ficam no `localStorage` (`casacompras.v1`) e as credenciais do quadro em `casacompras.sync`. O servidor grava em `server/data/boards.json`, ignorado pelo Git. **Nenhum dado pessoal é enviado ao GitHub**: o repositório contém apenas código, ícones e o APK.

## Licença

MIT
