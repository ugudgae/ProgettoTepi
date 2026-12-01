# ToDo — Parcheggio concorrente

## Spiegazioni teoriche complete
- [x] Spiegare in modo discorsivo e completo thread, risorse condivise, race condition, sezione critica, semafori contatori, mutex, deadlock, fairness, prestazioni e invarianti, con diagrammi e immagini pertinenti; distinguere attesa media, occupazione media nel tempo e picco.

## Codice C leggibile e interattivo
- [x] Mostrare il codice C effettivo in schede separate per Win32, Win32 compatibile con Visual Studio Express 2012 e pthread, mantenendo le due versioni esistenti; fornire numeri di riga, evidenziazione sintassi, indentazione corretta, pulsante copia e download del sorgente.
- [x] Aggiungere una variante Win32 autonoma per VS Express 2012 in C ANSI C89, lasciando intatti i sorgenti Win32 e Linux/POSIX già presenti; indicare compilazione e impostazione dei precompiled headers.
- [x] Commentare ed esemplificare le primitive più complesse: `CreateSemaphore`, `WaitForSingleObject`, `EnterCriticalSection`, `CreateThread`, `ReleaseSemaphore`, `difftime` e calcolo del tasso di occupazione.

## Simulatore nel sito
- [x] Fornire un simulatore interattivo ispirato alla logica del programma C, con avvio, pausa, azzeramento, velocità regolabile e numero di veicoli.
- [x] Aggiornare in tempo reale stalli standard, VIP, accessibili per persone con disabilità, rosa per persone in gravidanza e di ricarica elettrica; mostrare per ciascuna categoria quanti stalli sono occupati, oltre alla capienza totale, e la coda.
- [x] Mostrare un log in stile terminale, statistiche finali (attesa media e tasso di occupazione) e il confronto lento con/senza sincronizzazione per visualizzare l'overbooking; consentire pausa e ripresa del confronto; chiarire che il simulatore browser è JavaScript e non un compilatore C.
- [x] Calibrare la prova predefinita per mostrare tutte le categorie e produrre un’attesa media minima ma non nulla, senza generare una coda eccessiva.

## Navigazione, accessibilità e verifica
- [x] Sostituire il marchio generico con un logo SVG originale, riconoscibile a scala piccola, coerente con il tema dei flussi concorrenti e aggiornato anche nei metadati del progetto.
- [x] Includere indice laterale, indicatore di avanzamento della lettura, layout responsive e accessibile anche su smartphone.
- [x] Rimuovere la sezione dedicata a cosa andava sistemato nel sorgente allegato.
- [x] Ridisegnare i controlli del laboratorio in gruppi distinti, con unità, valore corrente e spiegazione esplicita della velocità.
- [x] Includere verifica con casi di prova, risultati attesi, invarianti e una sintesi dei test; le prove documentano compilazione GCC rigorosa e quattro esecuzioni POSIX senza errori, oltre allo stress test browser con 40 veicoli.

## Recupero e consegna WebDev
- [x] Ricreare il sito web a partire dall’archivio fornito, preservando contenuti, struttura, asset visivi e interazioni presenti nei sorgenti.
- [x] Verificare che la Preview interattiva si carichi e che le interazioni principali rispondano correttamente.
- [x] Salvare il progetto come checkpoint WebDev e lasciarlo non pubblicato.

## Navigazione multi-pagina
- [x] Usare la CTA superiore “Vai alla simulazione”, collegata alla pagina `/simulatore/`, senza suggerire che il click avvii automaticamente la prova.
- [x] I link del menu superiore e del menu mobile navigano tra pagine interne distinte, non tra ancore nella stessa pagina, e restano nella stessa scheda del browser.
- [x] Evitare la voce duplicata “Simulatore” nei menu principale e mobile; mantenere l’accesso chiaro tramite la CTA “Vai alla simulazione” e conservare i collegamenti didattici contestuali e l’indice laterale.
- [x] Le pagine distinte conservano contenuti, immagini e interazioni originali: modello, race condition, sincronizzazione, codice C, simulatore e verifica.

## Educazione civica: giustizia sociale ed etica dell’IA
- [x] Aggiungere una pagina distinta raggiungibile dal menu superiore e mobile, dedicata all’educazione civica con particolare attenzione a giustizia sociale ed etica dell’intelligenza artificiale.
- [x] Collegare i temi civici al parcheggio concorrente, distinguendo la correttezza tecnica della sincronizzazione dall’equità delle regole e della distribuzione di risorse limitate.
- [x] Includere principi di trasparenza, privacy, responsabilità, supervisione umana e possibilità di contestazione, con domande per una riflessione didattica; chiarire che il simulatore attuale è deterministico e non usa IA.


## Tema e contrasto
- [x] Aggiungere un pulsante accessibile per alternare la modalità chiara e scura, applicando la scelta a tutte le pagine e conservandola tra le visite.


## Miglioramenti della revisione visuale
- [x] Distinguere sulla home i valori del sorgente C (20 veicoli, 3 categorie) dai valori iniziali della simulazione browser (40 veicoli, 5 categorie), mantenendo esplicita la capienza totale di 50 stalli.
- [x] Correggere in tema scuro i testi a contrasto insufficiente nel simulatore, nel confronto guidato e nel link “Salta al contenuto”, puntando ad almeno 4,5:1 per il testo normale.
- [x] Rendere il menu mobile una barra orizzontale scorrevole su una riga, posizionarla sotto l’header sticky da 104 px e mantenere target interattivi di almeno 44 px.
- [x] Rendere esplicito il percorso didattico 00–07, mostrare nel menu mobile la numerazione delle tappe e fornire su ogni pagina un link contestuale alla tappa successiva o alla panoramica finale.

## Archivio Prompt AI
- [x] Aggiungere una pagina “Prompt AI” raggiungibile dai menu principale e mobile, distinta dalle otto tappe del percorso didattico.
- [x] Riportare per primi i dodici prompt elencati dall’utente, nello stesso ordine e senza correggere refusi o rimuovere ripetizioni; seguire i prompt disponibili di questa conversazione in ordine cronologico e aggiungere anche i nuovi prompt man mano che arrivano (archivio aggiornato fino al n. 31).
- [x] Mantenere la CTA “Vai alla simulazione” e aggiornare routing, manifest delle pagine e documentazione dei criteri del progetto.

## Allineamento del modello alla simulazione
- [x] Nella pagina “Il sistema”, mostrare le stesse cinque categorie e capienze della simulazione: 32 standard, 3 VIP, 5 accessibili, 5 rosa e 5 elettriche; aggiornare righe, barre e somma a 50.
- [x] Chiarire che il modello browser a cinque categorie estende il sorgente C e aggiungere in ordine cronologico i prompt di allineamento, ricontrollo e GitHub, preservandone il testo; contatore e numerazione aggiornati a 30.

## Revisione complessiva e repository GitHub
- [x] Ricontrollare le pagine, le route e la coerenza dei contenuti; aggiornare il test T03 alle cinque categorie browser mantenendo il riepilogo delle prove POSIX C riferito alle sue tre categorie.
- [ ] Collegare il progetto completo al GitHub dell’utente tramite il flusso di conferma WebDev; mantenere il repository privato e non pubblicare il sito web senza una scelta esplicita di hosting/visibilità.
