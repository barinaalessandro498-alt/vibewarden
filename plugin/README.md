# VibeWarden per Claude Code

Trova i problemi di sicurezza nelle app create con l'AI e li corregge insieme a te, un problema alla volta. Controlla chiavi API e segreti nel codice e nella cronologia git, file `.env` esposti, tabelle Supabase senza RLS, regole Firebase aperte, CORS troppo permissivo, dipendenze con vulnerabilità note e API senza controllo di login.

Il tuo codice non lascia mai il tuo computer: la scansione gira in locale. L'unica chiamata di rete va a OSV.dev, con solo nomi e versioni dei pacchetti, e si disattiva chiedendo una scansione offline.

## Installazione

In Claude Code:

```
/plugin marketplace add barinaalessandro498-alt/vibewarden
/plugin install vibewarden@vibewarden
```

## Comandi

- `/vibewarden:scan [cartella]`: esegue la scansione e riassume i problemi in parole semplici. Non modifica nessun file.
- `/vibewarden:fix [numero | ID regola]`: corregge un problema alla volta. Prima spiega cosa cambierà e aspetta il tuo "sì"; chiede una conferma separata per cancellare file, installare pacchetti o creare migrazioni; poi riesegue la scansione per verificare.

## Requisiti

Node.js 22 o successivo. Il plugin usa il comando `vibewarden` se è installato, altrimenti `npx github:barinaalessandro498-alt/vibewarden`.

Il plugin usa il tuo Claude Code e i tuoi token: VibeWarden non ha server e non vede il tuo codice.
