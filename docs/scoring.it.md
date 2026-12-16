# Come si calcola il punteggio

*English version: [scoring.md](scoring.md)*

Il punteggio va da **0** (molto a rischio) a **100** (nessun problema trovato).
L'implementazione è in `src/core/score.ts`: se cambia la formula, va aggiornato anche questo file.

## Formula

```
punteggio = max(0, arrotonda(100 − somma delle penalità))
```

| Gravità | Penalità |
|---|---|
| critica | 30 |
| alta | 12 |
| media | 4 |
| bassa | 1 |

Correzioni applicate alla penalità di ogni problema:

1. **Ripetizioni.** La prima occorrenza di una regola conta per intero, ogni occorrenza successiva della stessa regola vale il **50%**. Così venti file di log non pesano come venti problemi diversi.
2. **Da verificare.** I problemi trovati con un'euristica (marcati "da verificare") pesano il **50%**.
3. **Tetto per i critici.** Se c'è almeno un problema critico, il punteggio non supera **40**, anche se è l'unico problema. Un segreto pubblicato è grave a prescindere da quanto sia pulito il resto.

## Fasce

| Punteggio | Giudizio |
|---|---|
| 80-100 | buono |
| 50-79 | da migliorare |
| 0-49 | a rischio |

## Esempi

| Problemi trovati | Calcolo | Punteggio |
|---|---|---|
| nessuno | 100 | 100 |
| 1 bassa | 100 − 1 | 99 |
| 2 medie (stessa regola) | 100 − 4 − 2 | 94 |
| 1 alta + 1 media | 100 − 12 − 4 | 84 |
| 1 critica | 100 − 30 = 70, tetto 40 | 40 |
| 2 critiche (regole diverse) + 1 alta | 100 − 30 − 30 − 12 = 28 | 28 |

Il punteggio è un indicatore per confrontare le scansioni nel tempo, non una certificazione di sicurezza.
