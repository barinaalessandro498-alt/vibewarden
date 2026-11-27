Sospetto da verificare: l'API {{routeDesc}} in {{location}} non sembra controllare chi la sta chiamando. È un controllo euristico e potrebbe essere un falso allarme.

Fai così:
1. Leggi il codice dell'handler e, PRIMA di modificare qualcosa, dimmi se l'API è già protetta (anche tramite middleware, layout, wrapper o controlli in altri file) e se deve essere pubblica.
2. Se è pubblica per scelta (dati pubblici, webhook con verifica della firma…), spiegamelo e non cambiare nulla.
3. Se non è protetta e dovrebbe esserlo, aggiungi un controllo di autenticazione con il sistema già usato nel progetto (Supabase Auth, Auth.js/NextAuth, Clerk, JWT…) che risponda 401 agli utenti non autenticati, e verifica che ogni utente possa agire solo sui propri dati.
