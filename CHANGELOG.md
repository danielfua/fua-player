# Fua Player 2.4.0

- Sound X (experimental): objetos de altura Dolby Atmos/DTS:X renderizados para fone comum, logo e ícone SX na barra, O liga/desliga e Shift+O mostra/oculta os pontos dos objetos. Componente baixado separadamente na primeira ativação, por licenciamento; não é Dolby Atmos oficial/certificado.
- Equalizador de áudio de 10 bandas com presets, ao vivo e salvo.
- Configurações não pausam mais o filme.
- Limpeza de arquivos desnecessários e correções de estabilidade em todo o player.
- Fua Player Lite com repositório próprio: https://github.com/danielfua/fua-player-lite

# Fua Player 2.3.0

- HDR XP opcional, desligado ao iniciar, com ciclo sem compensação/−1/−2 pelo botão ou Shift+H.
- Limite HDR XP em nits nos Ajustes de imagem: leitura do pico informado pelo Windows, automático e substituição manual por monitor.
- Brilho do menu independente da compensação HDR XP; retorno às configurações anteriores ao desligar o efeito.
- Controles proporcionais em janelas estreitas, menus de velocidade, logos de estado e bandeiras de idiomas no áudio e nas legendas.
- Setas buscam o vídeo imediatamente em passos de cinco segundos; navegação dos ícones, menus, elenco e episódios por teclado.
- Janela dimensionada pela mídia, inclusive ao sair da tela cheia após abrir pela biblioteca; vídeos externos abrem no tamanho correto.
- Capturas JXL sem perdas, com data no nome, alta profundidade e informações de cor HDR preservadas.
- Corrige desaparecimento dos comandos ao abrir Ajustes de imagem e comandos repetidos no clique da barra.

Somente versão portátil para Windows x64. Extraia o ZIP e abra FuaPlayer.exe.
O HDR XP é um efeito opcional: depende das informações do Windows/driver e pode alterar sombras. O limite em nits não mede a luminosidade física da tela.

## Versão 2.2.1

- Corrige o download das miniaturas dos episódios usando o motor de rede do Node.js, evitando os timeouts do downloader anterior.
- Exibe a lista de episódios antes de terminar o download das imagens e mantém somente a temporada atual.
- Identifica arquivos mesmo quando o caminho varia entre maiúsculas e minúsculas.
- Preserva títulos em português e encerra o som de abertura somente depois que todas as notas terminam.

Somente versão portátil para Windows x64. Extraia o ZIP e abra FuaPlayer.exe.
Requer .NET Framework 4.8 e Microsoft Edge WebView2 Runtime. O pacote não inclui dados pessoais ou chaves de API.

## Novidades da versão 2.2.0

- Biblioteca em uma página, com navegação por rolagem, destaque de tela inteira e logos clicáveis.
- Elenco no player, nomes dos personagens e seleção de episódios da temporada atual por miniaturas.
- Capítulos na barra de progresso, prévia com tempo e nome do capítulo e título em português no topo.
- Selos HDR/HDR10/HDR10+, informações de áudio e legendas com bandeiras e rolagem.
- Volume do Windows, ajuste por roda do mouse e melhorias no seletor Anime4K.
- Atualização do progresso ao voltar à biblioteca e clique de episódios limitado à miniatura e ao botão.
- Abertura em tela cheia, som completo e ajustes de animações, layout e ícone.
- Comandos de voz locais em português, opcionais nas configurações.

Somente versão portátil para Windows x64: extraia o ZIP e abra FuaPlayer.exe.
Necessita .NET Framework 4.8 e Microsoft Edge WebView2 Runtime. Configure suas pastas e suas próprias chaves TMDB/OMDb.
O pacote não inclui biblioteca pessoal, histórico, credenciais ou mídias.
