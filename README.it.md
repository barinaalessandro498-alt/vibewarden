# VibeWarden

*Read in English: [README.md](README.md)*

**Trova i problemi di sicurezza nelle app create con l'AI, te li spiega in parole semplici e ti dà il prompt per correggerli.**

Claude Code, Cursor, Lovable e Bolt ti fanno costruire un'app in un pomeriggio. Ogni tanto però lasciano una chiave API nel codice, una tabella Supabase aperta a tutti o un file `.env` nel repository. VibeWarden li trova in pochi secondi e, per ogni problema, scrive il prompt da incollare nel tuo assistente AI per sistemarlo.

```bash
npx github:barinaalessandro498-alt/vibewarden scan --lang it
```

> **Il tuo codice non lascia mai il tuo computer.** Niente server, niente account, niente telemetria. L'unica chiamata di rete va a [OSV.dev](https://osv.dev), con solo nomi e versioni dei pacchetti, e si spegne con `--offline`.

**Ogni funzione è gratuita per uso personale e non commerciale**: i 50 controlli, i report HTML e SARIF, i commenti sulle pull request, il controllo del sito pubblicato. Per usarlo al lavoro, in un'azienda o per dei clienti serve [Pro](#free-e-pro).

I messaggi seguono la lingua del computer: se è in italiano VibeWarden parla italiano da solo, altrimenti usa `--lang it`.

**Prima volta?** Leggi la [guida completa (PDF)](https://vibewarden.pages.dev/it/guida-vibewarden.pdf): prima scansione, correzione con l'AI, hook pre-commit, GitHub Action, controllo del sito e Pro.

## Cosa controlla

| Area | Esempi | Regole |
|---|---|---|
| **Segreti** | Chiavi Anthropic, OpenAI, Stripe, Supabase `service_role`, AWS, GitHub, chiavi private. Anche nella **cronologia git** e nelle variabili `NEXT_PUBLIC_` / `VITE_` / `EXPO_PUBLIC_` | SEC001-SEC020 |
| **Servizi esterni** | Gemini, Groq, OpenRouter, xAI, Hugging Face, Replicate, Slack, Discord, Telegram, SendGrid, Resend, Mailgun, Twilio, Clerk, Stripe webhook, npm, Shopify, Mapbox, DigitalOcean, Linear, Notion | SEC009 |
| **Database** | Password scritta nell'indirizzo di connessione (Postgres, Supabase, MongoDB, MySQL, Redis) | SEC011 |
| **Segreti senza formato noto** | Valori casuali assegnati a `JWT_SECRET`, `apiKey`, `password`… *(da verificare)* | SEC015 |
| **File `.env`** | `.env` salvato nel repository o non escluso da `.gitignore` | ENV001-002 |
| **Supabase** | Tabelle senza RLS, policy `using (true)`, `service_role` nel browser, policy che non controllano il proprietario, bucket pubblici, funzioni `security definer` insicure, viste che aggirano la RLS | SUP001-003, SUP101-104 |
| **Firebase** | Regole aperte a tutti, "modalità test", scrittura ovunque, regole che si fidano di qualsiasi utente loggato | FIR001, FIR101-103 |
| **Dipendenze** | Pacchetti con vulnerabilità note (npm, pnpm, yarn, pip) tramite OSV.dev | DEP001-003 |
| **API** | Route Next.js ed Express senza controllo di login visibile *(da verificare)* | API001-002 |
| **CORS** | Qualsiasi origine accettata insieme ai cookie | COR001-003 |
| **File di debug** | Dump del database, log, source map pubbliche | DBG001-003 |
| **Sito pubblicato** | `.env` o `.git` scaricabili, segreti nel JavaScript, intestazioni di sicurezza, cookie di sessione, certificato HTTPS | WEB001-031 |

L'elenco completo delle 50 regole è in **[docs/rules.it.md](docs/rules.it.md)**; il punteggio da 0 a 100 è spiegato in **[docs/scoring.it.md](docs/scoring.it.md)**.

VibeWarden è pensato per dare **pochi falsi allarmi**: la anon key di Supabase, la `apiKey` di Firebase e le chiavi pubblicabili non vengono segnalate, e nemmeno i database locali, gli indirizzi con variabili, i segnaposto e le chiavi nel tuo `.env.local` ignorato da git.

### Quanto è accurato

Il banco di prova incluso nel repository (`npm run bench`) contiene 65 casi tra segreti veri di 30 servizi e trappole tipiche.

| Versione | Segreti trovati (richiamo) | Segnalazioni corrette (precisione) |
|---|---|---|
| 0.1.1 | 22,7% | 90,9% |
| 0.2.0 | 100% | 100% |

Il banco è scritto insieme al motore, quindi la 0.2.0 è stata provata anche su 26.693 file reali di 30 librerie molto usate: i nuovi controlli non hanno aggiunto nessun falso allarme. Su un progetto reale qualche falso allarme è sempre possibile, e lo puoi zittire con `vibewarden-ignore`.

## Correggere con l'AI

Apri `fix-prompts.md`, copia il prompt del problema e incollalo in Claude Code o Cursor. Ogni prompt spiega il problema con l'estratto già mascherato, elenca i passi per correggerlo, ti dice cosa fare a mano (per esempio rigenerare una chiave) e vieta all'AI di stampare segreti. I prompt sono modelli scritti a mano, **senza nessuna AI dal nostro lato**.

## Plugin per Claude Code

```text
/plugin marketplace add barinaalessandro498-alt/vibewarden
/plugin install vibewarden@vibewarden
```

`/vibewarden:scan` riassume i problemi in parole semplici; `/vibewarden:fix [numero]` li corregge uno alla volta, chiedendo conferma. Claude risponde nella lingua in cui scrivi.

## Blocca i segreti prima del commit

```bash
npx github:barinaalessandro498-alt/vibewarden install-hook
```

Ogni `git commit` che contiene un segreto o un file `.env` viene fermato. Il controllo guarda solo i file in stage, non usa la rete ed è istantaneo. Un hook già esistente resta com'è; con husky ti viene mostrata la riga da aggiungere.

## GitHub Action

```yaml
# .github/workflows/vibewarden.yml
name: Sicurezza
on: [push, pull_request]
permissions:
  contents: read
jobs:
  vibewarden:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          fetch-depth: 21
      - uses: barinaalessandro498-alt/vibewarden@v0.4.0
        with:
          lang: it
```

Gratis anche il caricamento in **GitHub Code Scanning** e il **commento sulla pull request**: tutti i dettagli in [docs/github-action.it.md](docs/github-action.it.md).

## Controllo del tuo sito pubblicato

```bash
npx github:barinaalessandro498-alt/vibewarden init          # nella cartella del progetto
# pubblica il sito con il file public/.well-known/vibewarden.txt appena creato
npx github:barinaalessandro498-alt/vibewarden scan-url https://ilmiosito.it
```

Solo siti tuoi (verificati con un file che solo il tuo computer può generare), solo richieste GET, al massimo 50 e una al secondo, un solo dominio, nessun indirizzo di rete privato.

## Free e Pro

Tutti i controlli e tutti i report sono gratuiti per uso personale e non commerciale, senza limiti. Pro è la licenza per l'**uso commerciale** (al lavoro, in azienda, per i clienti) e aggiunge un report con il tuo marchio da consegnare.

| | Free | Pro |
|---|:---:|:---:|
| Progetti personali, studio, hobby, associazioni no profit, scuole | ✅ | ✅ |
| **Uso commerciale**: al lavoro, in azienda, per clienti paganti | | ✅ |
| Tutti i 50 controlli (codice, Supabase, Firebase, dipendenze, sito pubblicato) | ✅ | ✅ |
| Report nel terminale, JSON, HTML e SARIF, `fix-prompts.md` | ✅ | ✅ |
| Plugin per Claude Code, hook pre-commit, GitHub Action, commenti sulle PR | ✅ | ✅ |
| Report HTML con **il tuo marchio** (nome e logo) e **il nome del cliente**, senza il marchio VibeWarden, pronto da stampare in PDF | | ✅ |
| Supporto prioritario via email | | ✅ |

```bash
npx github:barinaalessandro498-alt/vibewarden scan --html --brand "Studio Rossi" --brand-logo logo.png --client "Pizzeria Mario" --lang it
```

Il codice è pubblico ma non open source: vedi [Licenza](#licenza). Pro si attiva con una chiave di licenza (`vibewarden activate <chiave>`), verificata con Lemon Squeezy e poi valida **offline per 30 giorni**.

## Riferimento dei comandi

Con npx anteponi `npx github:barinaalessandro498-alt/vibewarden` al posto di `vibewarden`, oppure installalo una volta con `npm install -g github:barinaalessandro498-alt/vibewarden`. L'elenco completo delle opzioni è in `vibewarden help --lang it`.

**Codici di uscita:** `0` ok, `1` problemi sopra la soglia di `--fail-on`, `2` errore, `3` commit da bloccare (solo con `--staged`).

Requisiti: **Node.js 22** o successivo e **git**. Funziona su Windows, macOS e Linux.

## Privacy e rete

Le uniche chiamate di rete: api.osv.dev (nomi e versioni dei pacchetti, si spegne con `--offline`), api.lemonsqueezy.com (solo con Pro, per la licenza), le API di GitHub (solo con `--pr-comment` in GitHub Actions) e il tuo sito verificato (solo con `scan-url`). Nessuna telemetria, nessun server di VibeWarden.

## Domande frequenti

**È un falso allarme, come lo zittisco?** Aggiungi un commento `vibewarden-ignore` sulla riga o su una riga di solo commento appena sopra; con `vibewarden-ignore SEC001` escludi una sola regola.

**Ho tolto la chiave dal codice: sono a posto?** No: una chiave finita in un commit o in una build pubblicata va **rigenerata** dal pannello del servizio.

**Sostituisce un penetration test?** No. Trova gli errori più comuni delle app fatte in fretta: un punteggio alto è un buon segno, non una certificazione.

## Licenza

VibeWarden è source-available con licenza [PolyForm Noncommercial 1.0.0](LICENSE): gratuito per uso personale e non commerciale, mentre l'uso commerciale richiede una licenza Pro. [LICENSING.it.md](LICENSING.it.md) la spiega in parole semplici. Le versioni fino alla 0.3.0 sono uscite con licenza MIT e restano MIT.
