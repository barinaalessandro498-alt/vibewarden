In {{location}} c'è una chiave segreta ({{secretType}}, anteprima {{masked}}) dentro un file .env che git sta tracciando, o che non è escluso da `.gitignore`.

Fai così:
1. Se il file è già nel repository, toglilo senza cancellarlo dal disco: `git rm --cached {{file}}`.
2. Aggiungi a `.gitignore` le righe `.env`, `.env.*` e `!.env.example`, se mancano, e verifica con `git check-ignore -v {{file}}` che il file risulti ignorato.
3. Crea o aggiorna `.env.example` con gli stessi nomi di variabile ma valori vuoti.

Cosa devo fare io (non tu): la chiave va considerata compromessa perché resta nella cronologia git. Spiegami come rigenerarla: {{rotateWhere}}.
