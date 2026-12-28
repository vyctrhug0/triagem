# Triagem

App pessoal de limpeza de galeria, para Android 11 ou mais novo.

## Como as atualizações chegam ao celular

O app consulta `app/version.json` neste repositório (branch `main`) ao ser aberto. Se houver versão nova, baixa os arquivos de `app/`, confere o SHA-256 de cada um e troca na tela inicial. Se a versão nova não abrir, volta para a anterior.

Para publicar uma mudança na interface:

1. Edite `app/index.html` ou `app/app.js`.
2. Rode `python3 test/test.py`.
3. Rode `python3 publicar.py "O que mudou"`.
4. Faça commit e push para `main`.

Mudanças em `src/`, `res/` ou `AndroidManifest.xml` exigem um APK novo: aumente `android:versionCode`, `Updater.NATIVE` e `minNativo`, e rode `./build.sh`.

## Fotos repetidas (`app/similar.js`)

- **Mesma cena:** até 2 minutos entre fotos e 10 minutos no total, com imagem parecida.
- **Cópia da mesma foto:** qualquer data, com critério quase idêntico.
- **Fora da análise:** vídeos, capturas de tela, documentos com texto e imagens lisas.
- **Melhor foto:** nitidez, luz e tamanho do arquivo. Fotos de obras ou marcadas como "manter" nunca são apagadas.
- Ao mudar o cálculo, aumente `V` para refazer a análise.

## Fotos ruins, visitas e álbuns (`app/extra.js`)

- **Fotos ruins:** `Sim.defect` acusa só quando nem a parte mais nítida tem detalhe fino. Pega bem foto fora de foco; tremor, só o forte (cerca de 1 em 4 nos testes).
- **Visitas:** fotos do mesmo dia com menos de 90 minutos entre uma e outra.
- **Álbum:** move os arquivos para `Pictures/Obras/<obra>/`, menos os do WhatsApp.

## Segurança

- A interface tem a rede bloqueada. Só `Updater.java` acessa a internet, e apenas para baixar deste repositório.
- Mover para a lixeira e apagar sempre passam pela confirmação do Android.
- `chave.jks` (assinatura do APK) não pode vir para o repositório.
