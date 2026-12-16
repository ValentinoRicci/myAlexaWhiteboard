# Scheda della skill – testi da copiare nella console Alexa

Console Alexa → skill **La mia lavagna** → scheda **Distribution**.

## Skill Preview (Italian)

**Public Name**
```
La mia lavagna
```

**One Sentence Description**
```
Una lavagna a tutto schermo per scrivere e disegnare con le dita sul tuo Echo Show.
```

**Detailed Description**
```
Trasforma lo schermo del tuo Echo Show in una lavagna: lascia un messaggio alla famiglia, fai la lista delle cose da fare, disegna con i bambini o spiega un'idea con uno schizzo.

Scrivi e disegna con le dita, scegli tra 7 colori e 4 spessori, usa l'evidenziatore e la gomma. Puoi avere più pagine e scegliere lo sfondo a quadretti, a puntini o bianco. I disegni restano salvati sul dispositivo anche quando chiudi la lavagna.

Puoi anche dettare: di' "Alexa, scrivi ridare 50 euro a Sofia" e la frase compare sulla lavagna. A lavagna chiusa: "Alexa, chiedi alla mia lavagna di scrivere comprare il latte".

Altri comandi vocali, mentre la lavagna è aperta:
- "Alexa, pulisci la lavagna"
- "Alexa, togli l'ultimo segno"
- "Alexa, nuova pagina" / "pagina precedente"
- "Alexa, usa il rosso" (nero, rosso, blu, verde, arancione, viola, bianco)
- "Alexa, prendi la gomma" (penna, evidenziatore, gomma)
- "Alexa, cambia sfondo"
Per chiuderla di': "Alexa, esci".

Questa skill funziona solo sui dispositivi Echo con schermo.
```

**What's new?** (solo per gli aggiornamenti, alla prima pubblicazione si può lasciare vuoto)

**Example Phrases** (devono coincidere con le frasi del modello vocale)
```
Alexa, apri la mia lavagna
pulisci la lavagna
usa il rosso
```

**Small Skill Icon** → carica `assets/icona-108.png`
**Large Skill Icon** → carica `assets/icona-512.png`

**Category**: Productivity (o "Organizers & Assistants")

**Keywords**
```
lavagna, disegno, disegnare, appunti, promemoria, whiteboard, scrivere, famiglia
```

**Privacy Policy URL**
```
https://valentinoricci.github.io/myAlexaWhiteboard/privacy.html
```

**Terms of Use URL**: facoltativo, si può lasciare vuoto.

## Privacy & Compliance

| Domanda | Risposta |
|---|---|
| Does this skill allow users to make purchases or spend real money? | **No** |
| Does this Alexa skill collect users' personal information? | **No** |
| Is this skill directed to or does it target children under the age of 13? | **No** |
| Does this skill contain advertising? | **No** |
| Export Compliance | **Spuntare** |

**Testing Instructions**
```
The skill opens a full-screen drawing board (HTML web app, Alexa Web API for Games) and therefore requires an Echo device with a screen (e.g. Echo Show). On devices without a screen it tells the user that a screen is required and ends the session.

To test: say "Alexa, apri la mia lavagna", draw with a finger, then try the in-session voice commands: "scrivi comprare il latte", "pulisci la lavagna", "togli l'ultimo segno", "nuova pagina", "pagina precedente", "usa il rosso", "prendi la gomma", "cambia sfondo", "aiuto". "Alexa, esci" closes the board.

No account linking, no purchases, no personal data. Drawings are stored only in the device's browser storage.
```

## Availability

- **Who should have access**: Public
- **Countries**: Italy (oppure tutte le nazioni dove si parla italiano, la skill esiste solo in it-IT)

## Prima di inviare (Certification → Validation)

1. Il codice di `lambda/index.mjs` aggiornato deve essere incollato in Lambda e distribuito (**Deploy**).
2. Premere **Run** in *Certification → Validation* e correggere eventuali segnalazioni.
3. *Certification → Submission* → **Submit for review**.
