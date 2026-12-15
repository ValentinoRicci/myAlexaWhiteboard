// Skill "La mia lavagna": apre la lavagna web a schermo intero sull'Echo Show
// e le inoltra i comandi vocali (Alexa Web API for Games).
const Alexa = require('ask-sdk-core');

const WEB_APP_URL = 'https://valentinoricci.github.io/myAlexaWhiteboard/';
const TIMEOUT_SECONDS = 1800; // inattività massima prima che Alexa chiuda la pagina

const supportsHtml = (h) =>
  !!Alexa.getSupportedInterfaces(h.requestEnvelope)['Alexa.Presentation.HTML'];

// Manda un comando alla pagina già aperta
const toPage = (h, message, speech) => {
  const rb = h.responseBuilder.addDirective({
    type: 'Alexa.Presentation.HTML.HandleMessage',
    message
  });
  if (speech) rb.speak(speech);
  return rb.getResponse(); // shouldEndSession non impostato: la pagina resta aperta
};

const LaunchRequestHandler = {
  canHandle: (h) => Alexa.getRequestType(h.requestEnvelope) === 'LaunchRequest',
  handle(h) {
    if (!supportsHtml(h)) {
      return h.responseBuilder
        .speak('La lavagna funziona solo su un dispositivo Echo con schermo.')
        .withShouldEndSession(true)
        .getResponse();
    }
    return h.responseBuilder
      .addDirective({
        type: 'Alexa.Presentation.HTML.Start',
        request: { uri: WEB_APP_URL, method: 'GET' },
        configuration: { timeoutInSeconds: TIMEOUT_SECONDS }
      })
      .getResponse();
  }
};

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

const SimpleCommandHandler = {
  canHandle: (h) =>
    Alexa.getRequestType(h.requestEnvelope) === 'IntentRequest' &&
    SIMPLE[Alexa.getIntentName(h.requestEnvelope)] !== undefined,
  handle: (h) => toPage(h, SIMPLE[Alexa.getIntentName(h.requestEnvelope)])
};

// Valore risolto dello slot (sinonimi inclusi), altrimenti quello pronunciato
const slotValue = (h, name) => {
  const slot = Alexa.getSlot(h.requestEnvelope, name);
  if (!slot) return null;
  const res = slot.resolutions && slot.resolutions.resolutionsPerAuthority;
  if (res && res[0] && res[0].status.code === 'ER_SUCCESS_MATCH') {
    return res[0].values[0].value.name;
  }
  return slot.value || null;
};

const ColoreIntentHandler = {
  canHandle: (h) =>
    Alexa.getRequestType(h.requestEnvelope) === 'IntentRequest' &&
    Alexa.getIntentName(h.requestEnvelope) === 'ColoreIntent',
  handle(h) {
    const v = slotValue(h, 'colore');
    if (!v) return toPage(h, { action: 'none' }, 'Che colore? Nero, rosso, blu, verde, arancione, viola o bianco.');
    return toPage(h, { action: 'color', value: v });
  }
};

const StrumentoIntentHandler = {
  canHandle: (h) =>
    Alexa.getRequestType(h.requestEnvelope) === 'IntentRequest' &&
    Alexa.getIntentName(h.requestEnvelope) === 'StrumentoIntent',
  handle(h) {
    const v = slotValue(h, 'strumento');
    if (!v) return toPage(h, { action: 'none' }, 'Puoi usare penna, evidenziatore o gomma.');
    return toPage(h, { action: 'tool', value: v });
  }
};

// Messaggi dalla pagina (keepalive mentre si disegna)
const WebAppMessageHandler = {
  canHandle: (h) => Alexa.getRequestType(h.requestEnvelope) === 'Alexa.Presentation.HTML.Message',
  handle: (h) => h.responseBuilder.getResponse()
};

const HelpIntentHandler = {
  canHandle: (h) =>
    Alexa.getRequestType(h.requestEnvelope) === 'IntentRequest' &&
    Alexa.getIntentName(h.requestEnvelope) === 'AMAZON.HelpIntent',
  handle: (h) =>
    toPage(h, { action: 'none' },
      'Disegna con il dito. Puoi dire: pulisci la lavagna, nuova pagina, togli l\'ultimo segno, usa il rosso, oppure prendi la gomma.')
};

const FallbackIntentHandler = {
  canHandle: (h) =>
    Alexa.getRequestType(h.requestEnvelope) === 'IntentRequest' &&
    Alexa.getIntentName(h.requestEnvelope) === 'AMAZON.FallbackIntent',
  handle: (h) => toPage(h, { action: 'none' }, 'Non ho capito. Prova con: pulisci la lavagna, o usa il blu.')
};

const StopHandler = {
  canHandle: (h) =>
    Alexa.getRequestType(h.requestEnvelope) === 'IntentRequest' &&
    ['AMAZON.StopIntent', 'AMAZON.CancelIntent', 'AMAZON.NavigateHomeIntent']
      .includes(Alexa.getIntentName(h.requestEnvelope)),
  handle: (h) => h.responseBuilder.withShouldEndSession(true).getResponse()
};

const SessionEndedHandler = {
  canHandle: (h) => Alexa.getRequestType(h.requestEnvelope) === 'SessionEndedRequest',
  handle: (h) => h.responseBuilder.getResponse()
};

const ErrorHandler = {
  canHandle: () => true,
  handle(h, error) {
    console.log('Errore:', JSON.stringify(error));
    return h.responseBuilder.speak('Si è verificato un problema con la lavagna.').getResponse();
  }
};

exports.handler = Alexa.SkillBuilders.custom()
  .addRequestHandlers(
    LaunchRequestHandler,
    WebAppMessageHandler,
    SimpleCommandHandler,
    ColoreIntentHandler,
    StrumentoIntentHandler,
    HelpIntentHandler,
    FallbackIntentHandler,
    StopHandler,
    SessionEndedHandler
  )
  .addErrorHandlers(ErrorHandler)
  .withCustomUserAgent('myAlexaWhiteboard/1.0')
  .lambda();
