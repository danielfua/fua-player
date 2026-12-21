# Fua Player 2.4.0

Versão portátil para Windows x64. Extraia todo o ZIP e execute FuaPlayer.exe.

## Novidades

- **Sound X (experimental, desligado por padrão)** em Configurações → Áudio: renderiza os objetos de altura de faixas Dolby Atmos/DTS:X para fone comum, com logo própria (branca desligado, X azul ligado) e ícone SX clicável na barra de controles. Tecla O liga/desliga durante o filme; Shift+O mostra/oculta os pontos dos objetos sobre o vídeo. Não é Dolby Atmos oficial/certificado. Na primeira ativação o player baixa o componente Sound X separadamente, conferindo o SHA-256 — ele não vem no pacote por licenciamento. Nesse modo, desligue o DTS/som espacial do fone e do Windows.
- **Equalizador de áudio** em Configurações → Áudio: 10 bandas (31 Hz a 16 kHz, ±12 dB), presets Flat, Voz/diálogo, Cinema, Graves e Agudos, aplicado ao vivo e salvo. Vale com o Sound X ligado ou desligado; no Flat o som fica original.
- Abrir as Configurações não pausa mais o filme.
- Limpeza de arquivos desnecessários (cerca de 3,5 MB a menos por pacote) e correções de estabilidade: biblioteca sem congelar em pastas grandes, gravações de configurações seguras, caches com limite de tamanho e menos consumo parado.

O Fua Player Lite agora tem repositório próprio: https://github.com/danielfua/fua-player-lite

Requer Windows x64, .NET Framework 4.8 e Microsoft Edge WebView2 Runtime.
