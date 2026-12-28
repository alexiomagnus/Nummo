# Compilare e pubblicare l'app Android

L'app in `android/` mostra il sito pubblicato in una WebView. Le modifiche all'interfaccia arrivano con Hosting, senza un
nuovo APK. Funzionamento interno e tastiera: [App Android e tastiera](android-tastiera.md).

## Configurazione

Servono Android SDK (platform 37 e build-tools) e JDK 17 o successivo. In `android/local.properties` (ignorato da Git):

```properties
sdk.dir=/percorso/Android/Sdk
nummo.url=https://PROGETTO.web.app/
nummo.firebaseProject=PROGETTO
nummo.googleClientId=…apps.googleusercontent.com
```

`nummo.googleClientId` è il client OAuth web (`client_type` 3 di `firebase apps:sdkconfig ANDROID ID_APP`). Per l'accesso
Google registra in Firebase un'app Android `app.nummo.android` con SHA-1 e SHA-256 della chiave di firma. Chi collega un
altro progetto deve autorizzare questo client ([Firebase personale](firebase-personale.md)).

La chiave si indica in `android/keystore.properties` (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`, ignorato da
Git). **Conservane una copia**: senza la stessa chiave l'app installata non si può aggiornare.

## Inviti aperti dall'app

L'app apre da sé solo `/join` del sito (`nummo.url`), l'indirizzo degli inviti ai gruppi sincronizzati. All'installazione Android
controlla `/.well-known/assetlinks.json`, che Hosting serve da `public/assetlinks.json` (le cartelle nascoste non vengono caricate). Il
file contiene l'impronta SHA-256 pubblica della chiave di rilascio: con un'altra chiave va sostituita (`apksigner verify --print-certs`).
Pubblica quindi **prima il sito**, controlla che quell'indirizzo mostri l'impronta e poi l'APK. Verifica sul telefono con
`adb shell pm get-app-links app.nummo.android`: il sito deve risultare `verified`. Le build debug si provano indicando il componente:
`adb shell am start -a android.intent.action.VIEW -d 'http://localhost:8095/join#join=…' -n app.nummo.android.debug/app.nummo.android.MainActivity`.

## Compilazione

```sh
cd android
./gradlew assembleRelease   # APK firmato in app/build/outputs/apk/release/
./gradlew assembleDebug     # build locale: servire dist-demo su 127.0.0.1:8095 e usare adb reverse tcp:8095 tcp:8095
```

## Rilascio

L'app cerca gli aggiornamenti nelle release GitHub. Prima di installare verifica SHA-256, pacchetto, versione superiore e
stessa chiave di firma. Pubblica il sito compatibile prima di un APK che ne usa le novità.

1. Aumenta `versionCode` e `versionName` in `android/app/build.gradle.kts`, e `version` in `package.json` e `app.json`.
2. Compila con la stessa chiave e rinomina l'APK `Nummo-<versione>.apk`.
3. `sha256sum Nummo-<versione>.apk > Nummo-<versione>.apk.sha256`
4. Con il tag già inviato: `gh release create android-v<versione> Nummo-<versione>.apk Nummo-<versione>.apk.sha256 --verify-tag --title "Nummo Android <versione>" --notes-file note.md`.
   La release deve risultare Latest. Il testo compare nell'app come "Novità": scrivilo come elenco puntato, le prime tre voci
   si leggono in "Aggiornamento disponibile".
