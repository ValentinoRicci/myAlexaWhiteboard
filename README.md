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
| `lambda/` | Backend Node.js (ask-sdk-core) |

## Comandi vocali (con la lavagna aperta)

- "Alexa, pulisci la lavagna" / "cancella tutto"
- "Alexa, togli l'ultimo segno" / "rimetti l'ultimo segno"
- "Alexa, nuova pagina" / "pagina precedente" / "pagina successiva"
- "Alexa, usa il rosso" (nero, rosso, blu, verde, arancione, viola, bianco)
- "Alexa, prendi la gomma" (penna, evidenziatore, gomma)
- "Alexa, cambia sfondo"
- "Alexa, esci" chiude la lavagna

## Installazione della skill (Alexa-hosted, gratis)

1. https://developer.amazon.com/alexa/console/ask → **Create Skill**.
2. Nome `La mia lavagna`, lingua **Italian (IT)**, tipo **Custom**, hosting **Alexa-hosted (Node.js)**.
3. Nella scelta del template: **Import skill** e incolla
   `https://github.com/ValentinoRicci/myAlexaWhiteboard.git`
4. Attendi la creazione, poi **Build Model**.
5. Scheda **Test** → abilita il test in **Development**.
6. Sull'Echo Show (stesso account Amazon): "Alexa, apri la mia lavagna".

Facoltativo: routine nell'app Alexa con frase "apri lavagna" e azione personalizzata
"apri la mia lavagna", per aprirla con una frase più corta.

## Note

- I disegni sono salvati nel browser del dispositivo (localStorage).
- Se la skill resta inattiva 30 minuti Alexa chiude la pagina; mentre si disegna
  la pagina manda un segnale ogni 2 minuti per tenerla aperta.
