# Demo vulnerabile: BookIt

Un'app di prenotazioni fatta apposta **male**, per vedere VibeWarden all'opera senza usare il tuo codice.

```powershell
npm run build
npm run demo                              # crea demo/vulnerable-app
node dist/cli.js scan demo/vulnerable-app
```

La demo contiene di proposito un esempio per quasi ogni regola, e accanto alcuni file scritti **bene** che non devono essere segnalati (anon key di Supabase, `.env.example`, route protette, webhook, bucket privati).

## Perché la demo non è nel repository

I segreti della demo sono **finti e diversi a ogni esecuzione**: lo script `scripts/demo.mjs` li compone al momento. Nel repository non c'è nessuna stringa che somigli a una chiave vera, quindi:

- GitHub non blocca il push e non avvisa Stripe, AWS o GitHub stessi;
- nessuno può scambiare una chiave della demo per una chiave reale.

La cartella `demo/vulnerable-app/` è esclusa da git. Puoi cancellarla e rigenerarla quando vuoi: lo script cancella solo cartelle create da lui.

## Cosa deve trovare

L'elenco esatto delle regole attese è in `scripts/demo.mjs` (`EXPECTED_FREE`, `EXPECTED_PRO`) e viene verificato da `test/demo.test.ts` a ogni `npm test`.
