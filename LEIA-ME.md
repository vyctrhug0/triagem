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

## Segurança

- A interface tem a rede bloqueada. Só `Updater.java` acessa a internet, e apenas para baixar deste repositório.
- Mover para a lixeira e apagar sempre passam pela confirmação do Android.
- `chave.jks` (assinatura do APK) não pode vir para o repositório.
