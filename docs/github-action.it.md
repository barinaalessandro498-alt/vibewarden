# VibeWarden nella GitHub Action

*English version: [github-action.md](github-action.md)*

L'Action esegue la scansione a ogni push e pull request, **nel runner del tuo repository**: il codice non viene inviato a nessun servizio di VibeWarden. Tutto quello che trovi qui è gratuito.

## Configurazione minima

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
      - uses: barinaalessandro498-alt/vibewarden@v0.4.1
        with:
          lang: it
```

Il job fallisce se trova problemi di gravità **alta** o **critica**. Puoi cambiare la soglia con `fail-on`.

## Code Scanning e commento sulla pull request

Aggiungi i permessi e attiva le due uscite:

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
      - uses: barinaalessandro498-alt/vibewarden@v0.4.1
        with:
          lang: it
          upload-sarif: 'true'
          pr-comment: 'true'
```

## Opzioni

| Input | Default | Significato |
|---|---|---|
| `path` | `.` | Cartella da analizzare |
| `fail-on` | `high` | `critical`, `high`, `medium`, `low` oppure `none` (non fallisce mai); valgono anche `critica`, `alta`, `media`, `bassa`, `nessuna` |
| `upload-sarif` | `false` | Carica i risultati in Code Scanning |
| `pr-comment` | `false` | Commento riassuntivo sulla PR |
| `lang` | `en` | Lingua del commento e dei messaggi (`en` o `it`) |
| `version` | `0.4.1` | Versione di VibeWarden da eseguire (un tag di questo repository) |

## Da sapere

- **Repository privati:** il caricamento in Code Scanning richiede GitHub Code Security (servizio GitHub a pagamento). Senza, quel passaggio fallisce senza bloccare il job e il commento sulla PR funziona comunque.
- **PR da fork:** GitHub dà loro un token in sola lettura, quindi la scansione gira ma senza commento.
- **Cosa compare nel commento:** solo titoli e posizioni dei problemi. Estratti e anteprime dei segreti non vengono pubblicati, perché nei repository pubblici il commento è visibile a tutti.
- **Licenza:** nei repository di un'azienda, o di lavori fatti per dei clienti, la Action conta come uso commerciale e richiede una licenza Pro. Vedi [LICENSING.it.md](../LICENSING.it.md).
- **Rete:** dal runner partono solo le richieste a GitHub (per scaricare VibeWarden e pubblicare il commento) e a OSV.dev (nomi e versioni dei pacchetti).
