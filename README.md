# Second Brain

Task manager minimale per macOS. 100% locale, niente cloud, niente account.

![Icona Second Brain](icons/icon-192.png)

## Funzionalità

- **Cartelle** per organizzare i task (Sysadmin, Personale, …)
- **Priorità** P1/P2/P3 con bandierine colorate
- **Sotto-task** illimitati
- **Drag & drop** per riordinare
- **Sezione "Completati"** collassabile con timestamp
- **Cestino** con ripristino
- **Light / Dark** mode con toggle in sidebar
- **Menu bar quick capture**: icona del cervello sempre disponibile in alto a destra del Mac per aggiungere task al volo (anche se l'app principale è chiusa)
- Storage in localStorage WKWebView, nessun server, nessuna telemetria

## Architettura

```
Second Brain.app          → Swift WKWebView wrapper (~570 KB)
                            mostra l'UI (HTML/CSS/JS embeddati nel bundle)

Second Brain Menu.app     → Swift status bar agent (~140 KB)
                            popover quick capture + HTTP server localhost:38731

Comunicazione             → JSON file in ~/Library/Application Support/SecondBrain/
                            l'app principale fa polling per importare task pendenti
                            nell'Inbox folder
```

L'app principale all'avvio lancia anche la menu bar agent. Quando viene chiusa, la menu bar si auto-spegne osservando `NSWorkspaceDidTerminateApplicationNotification`.

## Build

Serve solo macOS con Command Line Tools installati (Swift).

```bash
./rebuild.sh
```

Questo:
1. Compila il binario Swift Universal (Intel + ARM)
2. Costruisce il bundle `.app` con i file web embeddati
3. Firma ad-hoc
4. Installa in `/Applications/`
5. Genera il DMG di distribuzione in `app-swift/Second Brain.dmg` e lo copia in `docs/`

## Distribuzione

La landing page in `docs/` è pubblicabile gratis su **GitHub Pages**:

1. `git init` + commit + push su un repo GitHub
2. Repository **Settings → Pages → Source: `main` branch, folder: `/docs`**
3. Aspetta ~1 minuto, il sito è online a `https://USERNAME.github.io/REPONAME/`

Il DMG (~300 KB) è dentro `docs/Second-Brain.dmg`, scaricabile direttamente dalla landing.

## Sviluppo

I file web (HTML/CSS/JS) nella root della repo sono i sorgenti. Vengono copiati dentro `Second Brain.app/Contents/Resources/web/` durante la build. Modifica → `./rebuild.sh` → riapri.

Per fare debug del WebView in tempo reale senza ricompilare: apri `index.html` direttamente nel browser (alcune funzionalità che dipendono dal custom URL scheme `sb://` non funzioneranno, ma il 95% sì).

## Licenza

Personal use, no warranty.
