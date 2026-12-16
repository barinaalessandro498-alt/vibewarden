# VibeWarden

**Trova i problemi di sicurezza nelle app create con l'AI, te li spiega in parole semplici e ti dà il prompt per correggerli.**

Claude Code, Cursor, Lovable e Bolt ti fanno costruire un'app in un pomeriggio. Ogni tanto però lasciano una chiave API nel codice, una tabella Supabase aperta a tutti o un file `.env` nel repository. VibeWarden li trova in pochi secondi e, per ogni problema, scrive il prompt da incollare nel tuo assistente AI per sistemarlo.

```bash
npx github:barinaalessandro498-alt/vibewarden scan
```

> **Il tuo codice non lascia mai il tuo computer.** Niente server, niente account, niente telemetria. L'unica chiamata di rete va a [OSV.dev](https://osv.dev), con solo nomi e versioni dei pacchetti, e si spegne con `--offline`.

---

## Indice

- [Cosa vedi](#cosa-vedi)
- [Cosa controlla](#cosa-controlla)
- [Correggere con l'AI](#correggere-con-lai)
- [Plugin per Claude Code](#plugin-per-claude-code)
- [Blocca i segreti prima del commit](#blocca-i-segreti-prima-del-commit)
- [GitHub Action](#github-action)
- [Controllo del tuo sito (Pro)](#controllo-del-tuo-sito-pro)
- [Free e Pro](#free-e-pro)
- [Riferimento dei comandi](#riferimento-dei-comandi)
- [Privacy e rete](#privacy-e-rete)
- [Domande frequenti](#domande-frequenti)
- [Limiti](#limiti)
- [Sviluppo](#sviluppo)

---

## Cosa vedi

```text
VibeWarden 0.1.0 · progetto "bookit" · 32 file analizzati in 0,5 s

Punteggio: 11/100 ██░░░░░░░░░░░░░░░░░░ a rischio

 CRITICA  SEC010 Segreto in una variabile visibile dal browser
   .env.local:2
   Segreto: sk-proj-…XaoF (OpenAI API key)
   > NEXT_PUBLIC_OPENAI_API_KEY=sk-proj-…XaoF
   Le variabili che iniziano con NEXT_PUBLIC_, VITE_, EXPO_PUBLIC_ e simili vengono copiate nel
   codice che arriva al browser. Chiunque apra il tuo sito può leggerle in pochi clic e usare il
   segreto a tuo nome.

 CRITICA  SUP001 Tabella Supabase senza Row Level Security
   supabase/migrations/20240101000000_init.sql:5
   > create table public.bookings (id uuid primary key, user_id uuid, day date);
   Senza RLS chiunque abbia la chiave pubblica, che è nel codice del tuo sito, può leggere e
   modificare tutta la tabella direttamente dal browser. Bastano gli strumenti per sviluppatori.

Riepilogo: 3 critiche · 2 alte · 1 media · 2 basse
Prompt di correzione pronti da incollare in Claude Code o Cursor: fix-prompts.md
```

I segreti compaiono **sempre mascherati** (`sk-proj-…XaoF`): il valore completo non viene mai stampato, salvato né inviato da nessuna parte.

Ogni scansione produce anche:

| File | A cosa serve |
|---|---|
| `vibewarden-report.json` | Tutti i risultati, per script e strumenti |
| `fix-prompts.md` | Un prompt di correzione per ogni problema |

Aggiungili al tuo `.gitignore`.

## Cosa controlla

| Area | Esempi | Regole |
|---|---|---|
| **Segreti** | Chiavi Anthropic, OpenAI, Stripe, Supabase `service_role`, AWS, GitHub, chiavi private. Anche nella **cronologia git** e nelle variabili `NEXT_PUBLIC_` / `VITE_` / `EXPO_PUBLIC_` | SEC001-SEC020 |
| **Servizi esterni** | Gemini, Groq, OpenRouter, xAI, Hugging Face, Replicate, Slack, Discord, Telegram, SendGrid, Resend, Mailgun, Twilio, Clerk, Stripe webhook, npm, Shopify, Mapbox, DigitalOcean, Linear, Notion | SEC009 |
| **Database** | Password scritta nell'indirizzo di connessione (Postgres, Supabase, MongoDB, MySQL, Redis) | SEC011 |
| **Segreti senza formato noto** | Valori casuali assegnati a `JWT_SECRET`, `apiKey`, `password`… *(da verificare)* | SEC015 |
| **File `.env`** | `.env` salvato nel repository o non escluso da `.gitignore` | ENV001-002 |
| **Supabase** | Tabelle senza RLS, policy `using (true)`, `service_role` nel codice del browser | SUP001-003 |
| **Firebase** | Regole Firestore/Storage/Realtime DB aperte a tutti | FIR001 |
| **Dipendenze** | Pacchetti con vulnerabilità note (npm, pnpm, yarn, pip) tramite OSV.dev | DEP001-003 |
| **API** | Route Next.js ed Express senza controllo di login visibile *(da verificare)* | API001-002 |
| **CORS** | Qualsiasi origine accettata insieme ai cookie | COR001-003 |
| **File di debug** | Dump del database, log, source map pubbliche | DBG001-003 |
| **Pro** | 7 controlli avanzati Supabase/Firebase e 13 controlli sul sito pubblicato | SUP101-104, FIR101-103, WEB… |

L'elenco completo delle 50 regole, con gravità e spiegazione, è in **[docs/rules.md](docs/rules.md)**. Il punteggio da 0 a 100 è spiegato in **[docs/scoring.md](docs/scoring.md)**.

VibeWarden è pensato per dare **pochi falsi allarmi**:
- la anon key di Supabase, la `apiKey` di Firebase e le chiavi pubblicabili (Stripe `pk_`, PostHog `phc_`, Mapbox `pk.`) sono pubbliche per design e non vengono segnalate;
- gli indirizzi di database locali o in un container (`localhost`, `db`) e quelli con variabili (`${DB_PASS}`) non vengono segnalati;
- i segnaposto come `your-key-here` o `sk_live_xxxx` non vengono segnalati;
- una chiave nel tuo `.env.local` ignorato da git è nel posto giusto e non viene segnalata.

### Quanto è accurato

L'accuratezza sui segreti si misura con un banco di prova incluso nel repository (`npm run bench`). Contiene 65 casi: segreti veri di 30 servizi e trappole tipiche, come la configurazione pubblica di Firebase, i segnaposto di `.env.example`, i database locali, gli hash bcrypt e le etichette dell'interfaccia. I segreti sono generati a ogni esecuzione.

| Versione | Segreti trovati (richiamo) | Segnalazioni corrette (precisione) |
|---|---|---|
| 0.1.1 | 22,7% | 90,9% |
| 0.2.0 | 100% | 100% |

Il banco di prova è scritto insieme al motore, quindi dimostra soprattutto che i casi previsti funzionano. Per questo la 0.2.0 è stata provata anche su 26.693 file reali di 30 librerie molto usate (Next.js, Supabase, Firebase, Stripe, OpenAI, Discord, Telegram e altre), dove i segreti veri sono praticamente assenti: i nuovi controlli non hanno aggiunto nessun falso allarme. Sono numeri di laboratorio: su un progetto reale qualche falso allarme è sempre possibile, e lo puoi zittire con `vibewarden-ignore`.

## Correggere con l'AI

Apri `fix-prompts.md`, copia il prompt del problema che vuoi risolvere e incollalo in Claude Code o Cursor. Ogni prompt:

- spiega all'AI il problema e dove si trova, con l'estratto già mascherato;
- elenca i passi concreti per correggerlo nel modo giusto per quel caso;
- ti dice cosa devi fare tu a mano, per esempio rigenerare una chiave dal pannello del servizio;
- vieta all'AI di stampare segreti e le chiede conferma prima di cancellare file, installare pacchetti o riscrivere la cronologia git.

I prompt sono costruiti da modelli scritti a mano per ogni regola, **senza nessuna AI dal nostro lato**: usi il tuo assistente e i tuoi token.

## Plugin per Claude Code

```text
/plugin marketplace add barinaalessandro498-alt/vibewarden
/plugin install vibewarden@vibewarden
```

| Comando | Cosa fa |
|---|---|
| `/vibewarden:scan` | Esegue la scansione e ti riassume i problemi in parole semplici. Non modifica nulla. |
| `/vibewarden:fix [numero]` | Corregge **un** problema alla volta: spiega cosa cambierà, aspetta il tuo "sì", poi riesegue la scansione per verificare. |

## Blocca i segreti prima del commit

```bash
npx github:barinaalessandro498-alt/vibewarden install-hook
```

Da quel momento ogni `git commit` che contiene un segreto o un file `.env` viene fermato. Il controllo guarda **solo i file in stage**, non usa la rete ed è istantaneo.

- Se hai già un hook pre-commit, il tuo resta com'è: il controllo viene aggiunto in testa e `uninstall-hook` lo ripristina identico.
- Con husky VibeWarden non modifica nulla e ti mostra la riga da aggiungere.
- Se VibeWarden non è raggiungibile (per esempio offline), il commit **passa** con un avviso: meglio un controllo saltato che un commit impossibile.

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
      - uses: barinaalessandro498-alt/vibewarden@v0.2.0
```

Il job fallisce se trova problemi gravi. Con una licenza Pro carica i risultati in **GitHub Code Scanning** e pubblica un **commento riassuntivo sulla pull request**. Il commento contiene solo titoli e posizioni, mai estratti o anteprime dei segreti. Tutti i dettagli sono in [docs/github-action.md](docs/github-action.md).

## Controllo del tuo sito (Pro)

Oltre al codice, VibeWarden può controllare il sito **già pubblicato**: file `.env` o `.git` scaricabili, segreti nel JavaScript, source map, intestazioni di sicurezza, cookie di sessione, certificato HTTPS.

```bash
npx github:barinaalessandro498-alt/vibewarden init          # nella cartella del progetto
# pubblica il sito con il file public/.well-known/vibewarden.txt appena creato
npx github:barinaalessandro498-alt/vibewarden scan-url https://ilmiosito.it
```

Le regole, scritte nel codice e non disattivabili:

- **Solo siti tuoi.** La scansione parte solo se il sito espone il file di verifica generato da `init` sul **tuo** computer. Sul sito c'è solo un hash: chi lo legge non può usarlo per scansionarti.
- **Solo controlli passivi.** Solo richieste GET normali, nessun tentativo di attacco o di login, al massimo 50 richieste e una al secondo, con un User-Agent che rimanda a una pagina che spiega chi siamo.
- **Un solo dominio.** Nessuna richiesta a CDN o siti di terzi, nessun redirect seguito verso altri domini, nessun indirizzo di rete privato (protezione SSRF anche contro il DNS rebinding).

## Free e Pro

| | Free | Pro |
|---|:---:|:---:|
| Scansione del codice (segreti, .env, Supabase, Firebase, dipendenze, API, CORS) | ✅ | ✅ |
| Report nel terminale e JSON, `fix-prompts.md` | ✅ | ✅ |
| Plugin per Claude Code, hook pre-commit, GitHub Action | ✅ | ✅ |
| 7 controlli avanzati Supabase e Firebase | | ✅ |
| Report HTML | | ✅ |
| SARIF per GitHub Code Scanning e commento sulle PR | | ✅ |
| Controllo del sito pubblicato (`scan-url`) | | ✅ |

La parte Free è open source con licenza MIT. Pro si attiva con una chiave di licenza:

```bash
npx github:barinaalessandro498-alt/vibewarden activate <chiave>
```

La licenza viene verificata con Lemon Squeezy e poi funziona **offline per 30 giorni**. In CI basta impostare il secret `VIBEWARDEN_LICENSE`.

## Riferimento dei comandi

Con npx anteponi `npx github:barinaalessandro498-alt/vibewarden` al posto di `vibewarden`, oppure installalo una volta con `npm install -g github:barinaalessandro498-alt/vibewarden`.

```text
vibewarden scan [cartella]          Analizza un progetto (default: la cartella corrente)
  --fail-on <gravità>                critica | alta | media | bassa | nessuna (default: alta)
  --offline                          Nessuna chiamata di rete
  --no-history                       Non analizzare gli ultimi 20 commit
  --json                             Stampa il report JSON
  --report <file> / --no-report      Percorso del report JSON, o niente report
  --prompts <file> / --no-prompts    Percorso di fix-prompts.md, o niente prompt
  --staged                           Solo i file in stage (lo usa l'hook)
  --html, --sarif, --pr-comment      Funzioni Pro

vibewarden install-hook | uninstall-hook
vibewarden init | scan-url <url>
vibewarden activate <chiave> | license | deactivate
```

**Codici di uscita:** `0` ok, `1` problemi sopra la soglia di `--fail-on`, `2` errore, `3` commit da bloccare (solo con `--staged`).

Requisiti: **Node.js 22** o successivo e **git** (VibeWarden si scarica da GitHub: la prima esecuzione richiede circa un minuto, poi resta in cache). Funziona su Windows, macOS e Linux.

## Privacy e rete

| Quando | Verso | Cosa viene inviato |
|---|---|---|
| `scan` (si spegne con `--offline`) | api.osv.dev | Nomi e versioni dei pacchetti. Mai codice. |
| `activate`, e una volta ogni 30 giorni con Pro | api.lemonsqueezy.com | La chiave di licenza e un nome di istanza casuale |
| `--pr-comment` (solo in GitHub Actions) | API di GitHub | Il riepilogo, con il token del tuo repository |
| `scan-url` | Solo il tuo sito verificato | Richieste GET, come un normale browser |

Nient'altro. Nessuna telemetria, nessun server di VibeWarden.

## Domande frequenti

**È un falso allarme, come lo zittisco?**
Aggiungi un commento `vibewarden-ignore` sulla riga, oppure su una riga di solo commento appena sopra. Con `vibewarden-ignore SEC001` escludi una sola regola. Il numero di problemi esclusi viene sempre mostrato nel riepilogo, così nessuno li nasconde senza che si veda.

**Ho tolto la chiave dal codice: sono a posto?**
No. Una chiave finita in un commit, in una build pubblicata o in un repository pubblico va considerata compromessa: **rigenerala** dal pannello del servizio. VibeWarden te lo ricorda in ogni prompt.

**Perché alcune API sono "da verificare"?**
Senza eseguire il codice non si può sapere con certezza se una route è protetta, per esempio da un middleware in un altro file. Quei problemi pesano la metà nel punteggio e il prompt chiede all'AI di verificare prima di modificare.

**Sostituisce un penetration test?**
No. VibeWarden trova gli errori più comuni delle app fatte in fretta. Un punteggio alto è un buon segno, non una certificazione.

## Limiti

- L'analisi è statica, basata su schemi: vede ciò che è scritto nei file, non ciò che succede quando l'app gira.
- La cronologia git analizzata è quella degli ultimi 20 commit.
- File sopra 1 MB e righe minificate oltre 5.000 caratteri vengono saltati (i lockfile sono letti fino a 50 MB).
- `bun.lock` non è ancora supportato. Le vulnerabilità che hanno solo un punteggio CVSS v4 ricevono gravità "media".

## Sviluppo

```bash
npm install
npm test            # 226 test, nessuna rete necessaria
npm run bench       # banco di prova: precisione e richiamo sui segreti
npm run build
npm run demo        # crea demo/vulnerable-app, un'app volutamente vulnerabile
node dist/cli.js scan demo/vulnerable-app
npm run docs:rules  # rigenera docs/rules.md dal catalogo
```

I test non contengono nessun segreto reale né in formato riconoscibile: i segreti finti vengono composti a runtime. Lo stesso vale per la [demo](demo/README.md).

## Licenza

[MIT](LICENSE).
