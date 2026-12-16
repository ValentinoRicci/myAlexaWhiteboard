// Skill "La mia lavagna" - backend AWS Lambda (Node.js 22.x), nessuna dipendenza.
// Apre la lavagna web a schermo intero sull'Echo Show e le inoltra i comandi vocali
// (Alexa Web API for Games).

const WEB_APP_URL = 'https://valentinoricci.github.io/myAlexaWhiteboard/';
const TIMEOUT_SECONDS = 1800; // inattività massima prima che Alexa chiuda la pagina

// Comandi vocali semplici: intent -> azione per la pagina
const SIMPLE = {
  PulisciIntent: { action: 'clear' },
  IndietroIntent: { action: 'undo' },
  RipetiIntent: { action: 'redo' },
  NuovaPaginaIntent: { action: 'newPage' },
  PaginaPrecedenteIntent: { action: 'prevPage' },
  PaginaSuccessivaIntent: { action: 'nextPage' },
  SfondoIntent: { action: 'background' }
};

const HELP = "Disegna con il dito. Puoi dire: pulisci la lavagna, nuova pagina, " +
  "togli l'ultimo segno, usa il rosso, oppure prendi la gomma.";

// ---- costruzione delle risposte ----
const reply = ({ speech, directives, end } = {}) => {
  const response = {};
  if (speech) response.outputSpeech = { type: 'PlainText', text: speech };
  if (directives) response.directives = directives;
  if (end !== undefined) response.shouldEndSession = end; // non impostato = la pagina resta aperta
  return { version: '1.0', response };
};

// Manda un comando alla pagina già aperta
const toPage = (message, speech) =>
  reply({ speech, directives: [{ type: 'Alexa.Presentation.HTML.HandleMessage', message }] });

// Valore risolto dello slot (sinonimi inclusi), altrimenti quello pronunciato
const slotValue = (intent, name) => {
  const slot = intent.slots && intent.slots[name];
  if (!slot) return null;
  const auth = slot.resolutions && slot.resolutions.resolutionsPerAuthority;
  if (auth && auth[0] && auth[0].status.code === 'ER_SUCCESS_MATCH') {
    return auth[0].values[0].value.name;
  }
  return slot.value || null;
};

// Punto d'ingresso: funziona sia come trigger Alexa diretto sia via Function URL (HTTPS).
export const handler = async (event) => {
  const isHttp = event && event.requestContext && event.body !== undefined;
  if (!isHttp) return handleAlexa(event);

  let body;
  try {
    const raw = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body;
    body = JSON.parse(raw);
  } catch (e) {
    return { statusCode: 400, body: 'Richiesta non valida' };
  }

  // Accetta solo richieste della propria skill (variabile d'ambiente SKILL_ID)
  const skillId = process.env.SKILL_ID;
  const appId = (((body.context || {}).System || {}).application || {}).applicationId;
  if (skillId && appId !== skillId) {
    console.log('Skill ID non autorizzato:', appId);
    return { statusCode: 403, body: 'Non autorizzato' };
  }

  const result = await handleAlexa(body);
  return {
    statusCode: 200,
    headers: { 'Content-Type': 'application/json;charset=UTF-8' },
    body: JSON.stringify(result)
  };
};

const handleAlexa = async (event) => {
  const request = event.request || {};
  const supported = (((event.context || {}).System || {}).device || {}).supportedInterfaces || {};

  switch (request.type) {
    case 'LaunchRequest':
      if (!supported['Alexa.Presentation.HTML']) {
        return reply({ speech: 'La lavagna funziona solo su un dispositivo Echo con schermo.', end: true });
      }
      return reply({
        directives: [{
          type: 'Alexa.Presentation.HTML.Start',
          request: { uri: WEB_APP_URL, method: 'GET' },
          configuration: { timeoutInSeconds: TIMEOUT_SECONDS }
        }]
      });

    case 'Alexa.Presentation.HTML.Message':
      // keepalive dalla pagina mentre si disegna
      return reply();

    case 'IntentRequest': {
      const intent = request.intent || {};
      const name = intent.name;

      if (SIMPLE[name]) return toPage(SIMPLE[name]);

      if (name === 'ColoreIntent') {
        const v = slotValue(intent, 'colore');
        return v
          ? toPage({ action: 'color', value: v })
          : toPage({ action: 'none' }, 'Che colore? Nero, rosso, blu, verde, arancione, viola o bianco.');
      }
      if (name === 'StrumentoIntent') {
        const v = slotValue(intent, 'strumento');
        return v
          ? toPage({ action: 'tool', value: v })
          : toPage({ action: 'none' }, 'Puoi usare penna, evidenziatore o gomma.');
      }
      if (name === 'AMAZON.HelpIntent') return toPage({ action: 'none' }, HELP);
      if (['AMAZON.StopIntent', 'AMAZON.CancelIntent', 'AMAZON.NavigateHomeIntent'].includes(name)) {
        return reply({ end: true });
      }
      return toPage({ action: 'none' }, 'Non ho capito. Prova con: pulisci la lavagna, o usa il blu.');
    }

    case 'SessionEndedRequest':
      return reply();

    default:
      console.log('Richiesta non gestita:', JSON.stringify(request));
      return reply();
  }
};
