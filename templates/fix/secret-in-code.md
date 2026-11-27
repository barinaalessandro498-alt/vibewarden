In {{location}} c'è una chiave segreta ({{secretType}}, anteprima {{masked}}) scritta direttamente nel codice.

Fai così:
1. Sposta il valore in una o più variabili d'ambiente lato server ({{envVar}}) e leggile con `process.env` o con l'equivalente del linguaggio e del framework del progetto. I nomi NON devono iniziare con NEXT_PUBLIC_, VITE_, EXPO_PUBLIC_, REACT_APP_ o PUBLIC_.
2. Aggiungi i nomi delle variabili, senza valore, a `.env.example` e verifica che `.env`, `.env.local` e `.env*.local` siano in `.gitignore`.
3. Se il codice che usa la chiave gira nel browser, spostalo in una funzione server (API route, server action o edge function) e fai chiamare quella dal frontend.
4. Cerca nel resto del progetto altre copie della stessa chiave e trattale allo stesso modo.

Cosa devo fare io (non tu): la chiave va considerata compromessa. Spiegami come rigenerarla: {{rotateWhere}}. Ricordami poi di mettere il nuovo valore solo in `.env.local` e nelle variabili d'ambiente dell'hosting.
