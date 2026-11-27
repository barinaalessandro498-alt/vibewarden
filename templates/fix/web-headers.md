Le risposte del sito ({{location}}) non hanno l'intestazione di sicurezza `{{header}}`. Valore consigliato di partenza: `{{recommended}}`.

Fai così:
1. Trova dove il progetto imposta le intestazioni HTTP (es. `headers()` in `next.config`, `vercel.json`, `netlify.toml` o `_headers`, middleware Express come helmet, configurazione di nginx).
2. Aggiungi l'intestazione per tutte le pagine. Per la Content-Security-Policy parti da `Content-Security-Policy-Report-Only` se il sito usa script o font esterni, controlla gli errori nella console e passa alla versione definitiva quando non ce ne sono più.
3. Spiegami come verificarla dopo il deploy (strumenti per sviluppatori → Rete → intestazioni della risposta).
