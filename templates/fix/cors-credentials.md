In {{location}} il CORS accetta richieste da qualsiasi sito e allo stesso tempo permette l'invio di cookie o credenziali.

Fai così:
1. Sostituisci l'origine aperta con una lista esplicita di domini permessi, letta da una variabile d'ambiente (es. `ALLOWED_ORIGINS=https://miosito.it,https://www.miosito.it`).
2. Con `credentials: true` l'origine va confrontata con quella lista: non usare mai `origin: true`, `'*'` o il valore di `req.headers.origin` senza controllo.
3. Se l'API non usa cookie o sessioni, valuta di togliere `credentials: true`.
4. Mostrami la configurazione finale e spiegami come provarla con una richiesta da un'origine non permessa.
