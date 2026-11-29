# VibeWarden nella GitHub Action

L'Action esegue la scansione a ogni push e pull request, **nel runner del tuo repository**: il codice non viene inviato a nessun servizio di VibeWarden.

## Configurazione minima (gratis)

Crea `.github/workflows/vibewarden.yml`:

```yaml
name: Sicurezza
on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read

jobs:
  vibewarden:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          fetch-depth: 21 # serve al controllo degli ultimi 20 commit
      - uses: barinaalessandro498-alt/vibewarden@v0.1.0
```

Il job fallisce se trova problemi di gravità **alta** o **critica**. Puoi cambiare la soglia con `fail-on`.

## Con licenza Pro: Code Scanning e commento sulla PR

1. Repository → **Settings → Secrets and variables → Actions → New repository secret**: nome `VIBEWARDEN_LICENSE`, valore la tua chiave.
2. Aggiungi i permessi e la licenza al workflow:

```yaml
permissions:
  contents: read
  security-events: write # caricamento SARIF in Code Scanning
  pull-requests: write   # commento riassuntivo sulla PR

jobs:
  vibewarden:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          fetch-depth: 21
      - uses: barinaalessandro498-alt/vibewarden@v0.1.0
        with:
          license: ${{ secrets.VIBEWARDEN_LICENSE }}
```

In CI la licenza viene solo **validata** con Lemon Squeezy a ogni esecuzione: non consuma attivazioni.

## Opzioni

| Input | Default | Significato |
|---|---|---|
| `path` | `.` | Cartella da analizzare |
| `fail-on` | `alta` | `critica`, `alta`, `media`, `bassa` oppure `nessuna` (non fallisce mai) |
| `license` | vuoto | Chiave Pro, sempre da un secret |
| `upload-sarif` | `true` | Carica i risultati in Code Scanning (Pro) |
| `pr-comment` | `true` | Commento riassuntivo sulla PR (Pro) |
| `version` | `0.1.0` | Versione del pacchetto npm `vibewarden` |

## Da sapere

- **Repository privati:** il caricamento in Code Scanning richiede GitHub Code Security (servizio GitHub a pagamento). Senza, quel passaggio fallisce senza bloccare il job e il commento sulla PR funziona comunque.
- **PR da fork:** GitHub non passa i secret e dà un token in sola lettura, quindi la scansione gira in modalità gratuita e senza commento.
- **Cosa compare nel commento:** solo titoli e posizioni dei problemi. Estratti e anteprime dei segreti non vengono pubblicati, perché nei repository pubblici il commento è visibile a tutti.
- **Rete:** dal runner partono solo le richieste a npm (per scaricare VibeWarden), a OSV.dev (nomi e versioni dei pacchetti), a Lemon Squeezy (validazione della licenza) e alle API di GitHub (commento).
