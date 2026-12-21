# Fua Player

<p align="center"><img src="docs/fua-player.svg" width="128" alt="Fua Player"></p>

Player de mídia para Windows x64, com biblioteca de filmes e séries, reprodução integrada via libmpv e interface em português.

## Recursos

* Capas, logos, sinopses, elenco, temporadas, episódios e informações técnicas dos arquivos.
* Retomada por episódio e leitura/gravação dos arquivos de progresso compatíveis com Nova Video Player.
* Sound X (experimental, desligado por padrão): em **Configurações → Áudio**, renderiza os objetos de altura de faixas Dolby Atmos/DTS:X para fone comum, via motor Omniphony (não é Dolby Atmos oficial/certificado). A logo Sound X fica branca com o recurso desligado e com o X azul quando ligado, nas configurações e no ícone SX da barra de controles (X azul quando ligado, branco quando desligado; clicar alterna). Na primeira ativação o player baixa o componente Sound X (bridge oficial, não vem no pacote) conferindo o SHA-256. Nesse modo, desligue o DTS/som espacial do fone e do Windows. A tecla **O** liga/desliga o Sound X e **Shift+O** mostra/oculta os pontos dos objetos sobre o vídeo durante o filme, para comparar com o DTS do fone (ambas editáveis em Teclas de atalho).
* Equalizador de áudio em **Configurações → Áudio**: 10 bandas (31 Hz a 16 kHz, ±12 dB) com presets Flat, Voz/diálogo, Cinema, Graves e Agudos, aplicado ao vivo e salvo; vale com o Sound X ligado ou desligado, e no Flat o som fica original.
* Preferência por áudio PT-BR; legenda forçada em português quando o áudio é português e legenda completa em português para áudio original, se as faixas forem identificadas no arquivo.
* Áudio e legendas com listas roláveis; legendas ASS/SSA, SRT e PGS suportadas pelo motor.
* Atalhos editáveis, ajustes de imagem, informações de reprodução em páginas e retorno à biblioteca ao terminar.
* RTX Video HDR para fontes SDR quando GPU, driver e tela forem compatíveis; conteúdo HDR nativo segue o caminho HDR do motor. O recurso depende do hardware e das configurações do Windows.

* Anime4K em tempo real: A, A+A, B, B+B, C e C+A, com seletor e opção Desligado.
* Miniaturas por Thumbfast e retomada para arquivos abertos diretamente no player.

* Lista de episódios da temporada atual dentro do player, capítulos na linha do tempo e elenco com personagens.
* Biblioteca em página única e abertura em tela cheia.

## Usar a versão portátil

Baixe o ZIP em [Releases](https://github.com/danielfua/fua-player/releases), extraia para uma pasta com permissão de gravação e abra **FuaPlayer.exe**. Node.js, libmpv e MediaInfo acompanham o pacote.

Pré-requisitos do sistema: Windows 10/11 x64, .NET Framework 4.8 e [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). A instalação do Runtime é separada quando ele ainda não está disponível no Windows.

Na engrenagem da biblioteca, adicione as pastas de filmes/séries e configure sua própria chave [TMDB](https://www.themoviedb.org/settings/api). A chave [OMDb](https://www.omdbapi.com/apikey.aspx) é opcional para as notas disponíveis no serviço. O catálogo público não contém mídias, chaves, títulos pessoais nem histórico de reprodução.

## Compilar

No PowerShell, a partir da raiz do repositório:

```powershell
./scripts/get-dependencies.ps1
./app/node.exe ./tests/backup.test.cjs
./scripts/build-release.ps1
```

O download usa versões fixadas e verifica SHA-256 conforme `dependencies.lock.json`. O compilador C# do .NET Framework e o `tar.exe` do Windows são usados na compilação. Binários, pacotes, caches, preferências e chaves são ignorados pelo Git.

O aplicativo usa um serviço HTTP restrito a `127.0.0.1:8780`. Não é um servidor para acesso pela rede. `FUA_DATA_DIR` permite escolher outro diretório de dados para desenvolvimento e testes.

## Atalhos iniciais

Espaço: play/pause; ←/→: busca imediata de cinco segundos; ↑/↓: barras e navegação dos controles; PgUp/PgDn: episódios; Enter: selecionar; Esc: biblioteca; H: RTX HDR; Shift+H: modos HDR XP; F ou F11: tela cheia; A: menu de áudio; V: menu de legendas; J: exibir/ocultar legenda; K: percorrer informações; Ctrl+K: editar atalhos. Números 1–8 ajustam contraste, brilho, gama e saturação.

## Licença e créditos

GPL-3.0-or-later para o código do Fua Player. Consulte `LICENSE` e `licenses/THIRD-PARTY.md` para componentes de terceiros e respectivas origens. Cada serviço de metadados tem seus próprios termos. Este produto usa a API do TMDB, mas não é endossado nem certificado pelo TMDB.

## Prévia e vídeos externos

Abra um vídeo pelo Explorador com o FuaPlayer.exe principal para reproduzir sem passar pela biblioteca. Ao abrir novamente o mesmo arquivo, o player retoma a posição guardada automaticamente. O histórico fica em `data/external-history`, separado do cache de imagens e incluído nos backups. Arquivos alterados são tratados como uma nova mídia.

A prévia da barra usa Thumbfast com um mpv próprio, sem depender do mpv.net instalado. O extrator fica aberto durante a navegação e encerra após inatividade. Usa apenas uma imagem temporária, preserva a interpretação HDR no overlay e descarta as prévias ao fechar. Configure resolução e inatividade em **Engrenagem → Prévia e histórico**. O limite de mídias vale para as capas locais; o histórico de retomada continua separado.

## Anime4K

Clique em **A4K** ao lado da velocidade. O perfil ativo aparece em azul e a versão consta no menu. Inicia desligado e não altera o vídeo. A fluidez depende da GPU, resolução e perfil. SRGAN não incluído.

## HDR XP e capturas

O HDR XP inicia desligado. O botão ou Shift+H percorre desligado, ligado sem compensação, −1 e −2. A compensação é independente do brilho dos Ajustes de imagem. Ao desligar, o player restaura os parâmetros anteriores do HDR normal.

Em **Ajustes de imagem → Limite HDR XP**, o automático usa o pico disponível para a tela. O valor informado pelo Windows é exibido separadamente e não é uma medição física. O limite manual só atua com HDR XP ligado, permite reduzir esse destino e é salvo por monitor. Em outra tela, o player usa a leitura e o ajuste próprios dela. Se a leitura não estiver disponível, isso aparece no painel.

As capturas usam JXL sem perdas por padrão, com data e milissegundos no nome. PNG continua disponível no diálogo.

Fua Player Lite (somente reprodução)
----------------------------------
A edição Lite tem repositório próprio em https://github.com/danielfua/fua-player-lite e compartilha o mecanismo de reprodução da versão completa. Não depende de Node, WebView2 ou servidor de biblioteca. Mantém HDR XP, RTX HDR, Anime4K, áudio, legendas, prévias, capturas e retomada de arquivos locais. Recursos de catálogo, elenco e episódios pertencem à edição completa.

Para gerar o ZIP: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-lite-release.ps1`.
O resultado fica em `dist/FuaPlayerLite-Portable-1.0.2-Windows-x64.zip`, com SHA256 ao lado. Extraia tudo e abra `FuaPlayerLite.exe`. Os dados ficam na pasta `data` desse pacote; use uma pasta separada da edição completa. Requer Windows x64 e .NET Framework 4.8.
