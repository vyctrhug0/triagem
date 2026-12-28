#!/bin/bash
# Gera Triagem.apk. Requer (Ubuntu 24.04): aapt apksigner zipalign dalvik-exchange android-sdk-platform-23 openjdk-8-jdk-headless
set -euo pipefail
cd "$(dirname "$0")"
SDK=/usr/lib/android-sdk/platforms/android-23/android.jar
rm -rf build; mkdir -p build/classes; python3 publicar.py --conferir
/usr/lib/jvm/java-8-openjdk-amd64/bin/javac -nowarn -source 1.7 -target 1.7 -encoding UTF-8 -bootclasspath "$SDK" -d build/classes src/br/pessoal/triagem/*.java
dalvik-exchange --dex --min-sdk-version=26 --output=build/classes.dex build/classes
aapt package -f -M AndroidManifest.xml -S res -A app -I "$SDK" -F build/u.apk -0 arsc
(cd build && aapt add u.apk classes.dex >/dev/null)
zipalign -f 4 build/u.apk build/a.apk
[ -f chave.jks ] || keytool -genkeypair -keystore chave.jks -storetype PKCS12 -storepass triagem-local -alias app -keyalg RSA -keysize 3072 -validity 12000 -dname "CN=Triagem"
apksigner sign --ks chave.jks --ks-pass pass:triagem-local --out Triagem.apk build/a.apk
rm -f Triagem.apk.idsig
apksigner verify --verbose Triagem.apk | head -5
