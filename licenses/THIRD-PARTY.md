# Componentes de terceiros

O código específico do Fua Player é disponibilizado sob GPL-3.0-or-later. Os componentes abaixo conservam suas licenças e créditos próprios.

* **mpv/libmpv (mpv-omniphony 0.8.0)**: o motor de reprodução é o libmpv do projeto Omniphony (fork do mpv com o decodificador espacial `ad_orender`/`orender.dll`), GPL-3.0-or-later; texto GPL incluído. Pacote Windows x64 `libmpv-omniphony-v0.8.0-windows-x86_64.zip`, com URL e SHA-256 em `app/fua-native/runtime-source.json` e `dependencies.lock.json`. Código-fonte correspondente: https://github.com/mgth/Omniphony (tag `mpv-v0.8.0`) e https://github.com/mpv-player/mpv. libmpv incorpora outras bibliotecas, incluindo FFmpeg; suas condições também se aplicam aos binários. Para redistribuir uma compilação alterada, disponibilize o código-fonte correspondente e as receitas de compilação exigidas pelas licenças aplicáveis.
* **Bridge harletty (opcional, não incluída)**: o Atmos espacial usa as DLLs `harletty_*_bridge.dll` do projeto harletty-bridge, que NÃO fazem parte deste pacote por licenciamento. Ao ativar a opção, o Fua Player baixa o pacote oficial (v0.10.0, https://github.com/harletty/harletty-bridge) para a pasta de dados do usuário, conferindo o SHA-256 antes de extrair. As licenças dela acompanham o pacote baixado.
* **MediaInfoLib 26.05**: BSD-2-Clause; texto em `MediaInfo.html`. Código e distribuições: https://github.com/MediaArea/MediaInfoLib e https://mediaarea.net/MediaInfo.
* **Node.js 24.22.1**: licença MIT e avisos de componentes incorporados em `Node.txt`. Código: https://github.com/nodejs/node/tree/v24.22.1.
* **Microsoft WebView2 SDK 1.0.4314.35**: licença da Microsoft em `WebView2.txt`. O WebView2 Runtime instalado no Windows é um pré-requisito separado.
* **Free My TV**: origem conceitual do projeto inicial; preservamos os créditos MIT em `FreeMyTV-MIT.txt`. O aplicativo Windows não depende do aplicativo Android. Origem: https://github.com/simbasjungles/free-my-tv.

As imagens, fotografias, logotipos e dados de filmes/séries obtidos de TMDB e OMDb pertencem aos respectivos titulares. Não fazem parte do código-fonte nem são distribuídos no catálogo público. Cada instalação usa suas próprias chaves e deve observar os termos desses serviços. Este produto usa a API do TMDB, mas não é endossado nem certificado pelo TMDB.

* **Thumbfast**: MPL-2.0. Fonte: https://github.com/po5/thumbfast. Adaptações de integração, dimensões e caminhos estão no arquivo distribuído `fua-native/thumbfast.lua`. Texto completo em `Thumbfast-MPL-2.0.txt`.
* **Anime4K**: copyright bloc97 e colaboradores, MIT. Seis perfis GLSL locais v4.0, com licença integral preservada em cada arquivo. Fonte: https://github.com/bloc97/Anime4K. SRGAN e FSRCNNX não são incluídos.
* **mpv para Thumbfast**: Windows x64 de 2026-11-01, commit `48fca90e8c`, GPL. Fonte: https://github.com/mpv-player/mpv/tree/48fca90e8c. Receitas: https://github.com/shinchiro/mpv-winbuild-cmake. Pacote e SHA-256 em `dependencies.lock.json` e identificação do executável em `fua-native/thumbnail-runtime-source.json`.

* **NAudio 1.10.0**: MIT; texto em NAudio-MIT.txt. Fonte: https://github.com/naudio/NAudio/tree/v1.10.0.
* **Vosk 0.3.45** e **vosk-model-small-pt-0.3**: Apache-2.0; texto em Vosk-Apache-2.0.txt. Fonte: https://github.com/alphacep/vosk-api/tree/v0.3.45 e https://alphacephei.com/vosk/models. Runtime GCC incluído pelo pacote Windows, com GPL e exceção de runtime em GCC-Runtime-Exception.txt. Arquivos e hashes em dependencies.lock.json.
* **flag-icons**: MIT; licença em Flag-icons-MIT.txt. Fonte: https://github.com/lipis/flag-icons.
