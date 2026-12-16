// Skill "La mia lavagna" - backend AWS Lambda (Node.js 22.x), nessuna dipendenza.
// Apre la lavagna web a schermo intero sull'Echo Show e le inoltra i comandi vocali
// (Alexa Web API for Games).

import crypto from 'node:crypto';
import tls from 'node:tls';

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

const HELP = "Disegna con il dito, oppure dettami una frase: di' per esempio scrivi comprare il latte. " +
  "Puoi anche dire: pulisci la lavagna, nuova pagina, togli l'ultimo segno, usa il rosso, oppure prendi la gomma.";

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

// ---- verifica che la richiesta arrivi davvero da Alexa (obbligatoria per endpoint HTTPS) ----
// Passi richiesti da Amazon: URL del certificato, catena di certificati valida per
// echo-api.amazon.com, firma SHA-256 del corpo, timestamp entro 150 secondi.
const MAX_SKEW_MS = 150 * 1000;
const certCache = new Map(); // URL -> certificato foglia già validato
let trustedRoots = null;

const defaultRoots = () =>
  trustedRoots || (trustedRoots = tls.rootCertificates.map((p) => new crypto.X509Certificate(p)));

const defaultFetchPem = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error('download certificato fallito: ' + res.status);
  return res.text();
};

// L'URL deve essere https://s3.amazonaws.com[:443]/echo.api/...  (URL normalizza i "..")
const isValidCertUrl = (raw) => {
  let u;
  try { u = new URL(raw); } catch (e) { return false; }
  return u.protocol === 'https:' &&
    u.hostname === 's3.amazonaws.com' &&
    (u.port === '' || u.port === '443') &&
    u.pathname.startsWith('/echo.api/');
};

const splitPem = (pem) => pem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) || [];

const validateChain = (pems, now, roots) => {
  const certs = pems.map((p) => new crypto.X509Certificate(p));
  if (!certs.length) throw new Error('catena di certificati vuota');
  for (const c of certs) {
    if (now < Date.parse(c.validFrom) || now > Date.parse(c.validTo)) throw new Error('certificato non valido per data');
  }
  const leaf = certs[0];
  if (!/(^|,\s*)DNS:echo-api\.amazon\.com(\s*,|$)/.test(leaf.subjectAltName || '')) {
    throw new Error('certificato non emesso per echo-api.amazon.com');
  }
  for (let i = 0; i < certs.length - 1; i++) {
    if (!certs[i].checkIssued(certs[i + 1]) || !certs[i].verify(certs[i + 1].publicKey)) {
      throw new Error('catena di certificati non valida');
    }
  }
  const last = certs[certs.length - 1];
  const anchored = roots.some((r) =>
    r.fingerprint256 === last.fingerprint256 || (last.checkIssued(r) && last.verify(r.publicKey)));
  if (!anchored) throw new Error('autorità di certificazione non attendibile');
  return leaf;
};

export const verifyAlexaRequest = async (headers, rawBody, body, opts = {}) => {
  const now = opts.now ?? Date.now();
  const h = {};
  for (const k of Object.keys(headers || {})) h[k.toLowerCase()] = headers[k];

  const certUrl = h['signaturecertchainurl'];
  const signature = h['signature-256'];
  if (!certUrl || !signature) throw new Error('intestazioni di firma mancanti');
  if (!isValidCertUrl(certUrl)) throw new Error('URL del certificato non valido');

  const ts = Date.parse(body && body.request && body.request.timestamp);
  if (!Number.isFinite(ts) || Math.abs(now - ts) > MAX_SKEW_MS) throw new Error('timestamp fuori tolleranza');

  let leaf = certCache.get(certUrl);
  if (!leaf || now > Date.parse(leaf.validTo)) {
    const pem = await (opts.fetchPem || defaultFetchPem)(certUrl);
    leaf = validateChain(splitPem(pem), now, opts.roots || defaultRoots());
    certCache.set(certUrl, leaf);
  }
  if (!crypto.verify('sha256', rawBody, leaf.publicKey, Buffer.from(signature, 'base64'))) {
    throw new Error('firma non valida');
  }
};

// Punto d'ingresso: funziona sia come trigger Alexa diretto sia via Function URL (HTTPS).
export const handler = async (event) => {
  const isHttp = event && event.requestContext && event.body !== undefined;
  if (!isHttp) return handleAlexa(event);

  let body, rawBody;
  try {
    rawBody = Buffer.from(event.body, event.isBase64Encoded ? 'base64' : 'utf8');
    body = JSON.parse(rawBody.toString('utf8'));
  } catch (e) {
    return { statusCode: 400, body: 'Richiesta non valida' };
  }

  try {
    await verifyAlexaRequest(event.headers, rawBody, body);
  } catch (e) {
    console.log('Richiesta rifiutata:', e.message);
    return { statusCode: 400, body: 'Richiesta non verificata' };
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
        speech: 'Ecco la tua lavagna. Disegna con il dito, oppure chiedi aiuto.',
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
      if (name === 'TestoIntent') {
        const slot = intent.slots && intent.slots.testo;
        const testo = slot && slot.value;
        if (!testo) return toPage({ action: 'none' }, 'Cosa vuoi che scriva? Di\' per esempio: scrivi comprare il latte.');
        const message = { action: 'text', value: testo };
        // Lavagna non ancora aperta ("chiedi alla mia lavagna di scrivere..."): la apre e scrive
        if (!event.session || event.session.new) {
          if (!supported['Alexa.Presentation.HTML']) {
            return reply({ speech: 'La lavagna funziona solo su un dispositivo Echo con schermo.', end: true });
          }
          return reply({
            speech: 'Scritto sulla lavagna.',
            directives: [{
              type: 'Alexa.Presentation.HTML.Start',
              request: { uri: WEB_APP_URL, method: 'GET' },
              configuration: { timeoutInSeconds: TIMEOUT_SECONDS },
              data: message
            }]
          });
        }
        return toPage(message, 'Scritto.');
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
