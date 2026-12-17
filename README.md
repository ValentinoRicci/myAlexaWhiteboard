# myAlexaWhiteboard

Lavagna touch per scrivere e disegnare sull'Echo Show 15, apribile con la voce:
**"Alexa, apri la mia lavagna"**.

- Pagina web: https://valentinoricci.github.io/myAlexaWhiteboard/
- Skill Alexa (Web API for Games): apre la pagina a schermo intero e le inoltra i comandi vocali.

## Struttura

| Percorso | Contenuto |
|---|---|
| `index.html` | La lavagna (file unico, nessuna dipendenza) |
| `skill-package/skill.json` | Manifesto della skill (interfaccia `ALEXA_PRESENTATION_HTML`) |
| `skill-package/interactionModels/custom/it-IT.json` | Modello vocale in italiano |
| `lambda/index.mjs` | Backend AWS Lambda (Node.js, nessuna dipendenza, verifica firma Alexa) |
| `privacy.html` | Informativa privacy (pubblicata su GitHub Pages) |
| `assets/` | Icone della skill (108 e 512 px) |
| `DISTRIBUZIONE.md` | Testi da copiare nella scheda Distribution |

## Comandi vocali (con la lavagna aperta)

- "Alexa, scrivi ridare 50 euro a Sofia" (scrive la frase sulla lavagna)
- "Alexa, chiedi alla mia lavagna di scrivere comprare il latte" (la apre e scrive)
- "Alexa, pulisci la lavagna" / "cancella tutto"
- "Alexa, togli l'ultimo segno" / "rimetti l'ultimo segno"
- "Alexa, nuova pagina" / "pagina precedente" / "pagina successiva"
- "Alexa, usa il rosso" (nero, rosso, blu, verde, arancione, viola, bianco)
- "Alexa, prendi la gomma" (penna, evidenziatore, gomma)
- "Alexa, cambia sfondo"
- "Alexa, invia la lavagna" (foto + testo dettato su Telegram; anche con il pulsante ✉️)
- "Alexa, esci" chiude la lavagna

## Installazione della skill

Le skill Alexa-hosted non si possono più creare (dall'8/12/2026): il backend gira su AWS Lambda.

1. Console Alexa: skill Custom, *Provision your own*, *Start from Scratch*.
2. *Interaction Model → JSON Editor*: incolla `skill-package/interactionModels/custom/it-IT.json`, Save, Build.
3. *Interfaces*: attiva **Alexa Web API for Games**.
4. AWS Lambda, regione **Europe (Ireland) eu-west-1**: funzione Node.js 22.x, incolla `lambda/index.mjs`, Deploy.
5. Trigger **Alexa** (Alexa Skills Kit) con lo Skill ID della skill.
6. Console Alexa → *Endpoint*: AWS Lambda ARN della funzione, Save.
7. *Test* → Development, poi sull'Echo: "Alexa, apri la mia lavagna".

Facoltativo: routine nell'app Alexa con frase "apri lavagna" e azione personalizzata
"apri la mia lavagna", per aprirla con una frase più corta.

## Note

- I disegni sono salvati nel browser del dispositivo (localStorage).
- Se la skill resta inattiva 30 minuti Alexa chiude la pagina; mentre si disegna
  la pagina manda un segnale ogni 2 minuti per tenerla aperta.

## Invio su Telegram (uso personale)

Variabili d'ambiente della funzione Lambda:

| Chiave | Valore |
|---|---|
| `TELEGRAM_BOT_TOKEN` | token del bot creato con @BotFather |
| `TELEGRAM_CHAT_ID` | id della chat a cui inviare (da `getUpdates`) |
| `OWNER_USER_ID` | il tuo userId Alexa: solo tu puoi inviare (te lo suggerisce il primo messaggio) |

Timeout della funzione: almeno 15 secondi (Configurazione → Configurazione generale).

Come funziona: la skill consegna alla pagina un permesso firmato valido 10 minuti; la pagina carica
l'immagine su `<Function URL>/send`; Lambda controlla il permesso e la inoltra al bot.
