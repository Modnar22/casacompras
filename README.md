# CasaCompras 🧺

Planejador de compras para casa com lista, valores, links, fotos, parcelas, histórico de preços, pechinchas, orçamento e sincronização entre duas pessoas.

## Baixar / instalar

| Plataforma | Como |
|---|---|
| **Android (APK)** | Baixe `apk/CasaCompras-debug.apk` neste repositório e instale no celular (permitir fontes desconhecidas). |
| **PWA** | Abra o site publicado no celular e use "Adicionar à tela inicial". Funciona offline. |
| **Navegador** | Abra `index.html` em um navegador moderno. |
| **Windows/macOS/Linux** | `npm install && npm start` (Electron). Instaladores com `npm run build:win` / `:mac` / `:linux`. |

## Funcionalidades

- **Minha Lista**: nome, preço, quantidade, categoria, prioridade, link e foto. Busca, filtros e **reordenação por arrastar** (modo "Ordem manual"; em celular, pressione e segure a alça).
- **Parcelas**: ao marcar um produto como comprado, informe a data e se foi parcelado. Parcelas de valor igual; marque as pagas ou quite tudo. O painel mostra `% pago`, `valor pago / total` e `restante`, e **as parcelas pagas reduzem imediatamente o total planejado e o orçamento**.
- **Comprados**: quando liquidado, o item vai para o histórico com valor total pago, data da compra e comparação com o preço atual (subiu/caiu).
- **Pechinchas**: aba para promoções com link, loja e foto; botão "Adicionar à lista" transforma em produto.
- **Orçamento**: total planejado, a comprar, em parcelas, já pago e progresso do limite.
- **Sincronização**: quadro privado para **2 pessoas**, com código de convite e senha. Há também **convite por link**: ao abrir o link, o app mostra "X te convidou para participar deste planejamento" com **Aceitar/Recusar** (funciona no PWA e no APK via deep link). Veja `server/README.md`.
- **Atualização automática do APK**: o app verifica `version.json`; quando há versão nova, mostra botão com tamanho do download, barra de progresso e instala por cima do APK existente.
- **Backup** JSON, tema claro/escuro, modo compacto, menu recolhível, atalhos de teclado e layout responsivo.

## Sincronização entre duas pessoas

No servidor (veja `server/README.md`):

```bash
npm run sync:server     # http://localhost:3000
```

No app: **Configurações → Sincronização → Criar quadro**. Compartilhe o código de 6 caracteres e a senha com a outra pessoa, que escolhe **Entrar com convite**. As alterações de um aparecem no outro em segundos.

> Para usar fora da sua rede, hospede o servidor em IP/domínio acessível (ou túnel) com HTTPS. Por enquanto a URL é configurável no app; nada é enviado enquanto você não conectar um quadro.

## Gerar o APK

Requer Android Studio com SDK instalado e JDK 17 (o Gradle do Capacitor 6 não aceita o JDK 25 que vem com versões novas do Android Studio).

```bash
npm install
npm run build:web
npx cap sync android
cd android && gradlew.bat assembleDebug
```

O APK fica em `android/app/build/outputs/apk/debug/app-debug.apk` (cópia em `apk/`). Se o caminho do projeto tiver acentos, `android/gradle.properties` já contém `android.overridePathCheck=true`.

## Atalhos

| Tecla | Ação |
|---|---|
| `N` | Novo produto (ou pechincha, na aba correspondente) |
| `T` | Tema claro/escuro |
| `C` | Modo compacto |
| `Esc` | Fechar janela/foto |

## Estrutura

```
CasaCompras/
├── index.html / css / js      Interface e lógica
├── js/sync.js                 Adaptador local/remoto (convite + 2 pessoas)
├── server/                    Servidor Node sem dependências
├── android/                   Projeto Capacitor (APK)
├── apk/                       APK gerado
├── scripts/                   Copia web para www/ e gera ícones PWA
├── main.js / preload.js       Electron
└── manifest.webmanifest, sw.js, assets/   PWA
```

## Privacidade

Dados locais ficam no `localStorage` (`casacompras.v1`) e credenciais do quadro em `casacompras.sync` — **nenhum desses arquivos é versionado**. O servidor grava os quadros em `server/data/boards.json`, ignorado pelo Git. Senhas são salvas como hash SHA-256 com salt.

## Licença

MIT
