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
  "Puoi anche dire: pulisci la lavagna, nuova pagina, togli l'ultimo segno, usa il rosso, prendi la gomma, " +
  "oppure invia la lavagna, per mandarla su Telegram.";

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

// ---- invio della lavagna su Telegram ----
// Variabili d'ambiente: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, OWNER_USER_ID (consigliata).
// La pagina riceve dalla skill un permesso firmato valido 10 minuti e con quello
// carica l'immagine su <Function URL>/send; senza permesso valido l'invio è rifiutato.
const SEND_TOKEN_TTL_MS = 10 * 60 * 1000;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const PAGE_ORIGIN = new URL(WEB_APP_URL).origin;
let selfSendUrl = process.env.UPLOAD_URL || null; // ricavato dalla prima richiesta HTTPS

const telegramConfigured = () => !!(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);

const sendKey = () =>
  crypto.createHash('sha256').update('lavagna-send:' + (process.env.TELEGRAM_BOT_TOKEN || '')).digest();
const tokenSig = (exp) => crypto.createHmac('sha256', sendKey()).update(String(exp)).digest('base64url');

export const makeSendToken = (now = Date.now()) => {
  const exp = now + SEND_TOKEN_TTL_MS;
  return exp + '.' + tokenSig(exp);
};

export const checkSendToken = (token, now = Date.now()) => {
  const [exp, sig] = String(token || '').split('.');
  if (!exp || !sig || !(Number(exp) > now)) return false;
  const good = tokenSig(exp);
  return sig.length === good.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good));
};

const userIdOf = (event) => ((((event.context || {}).System || {}).user || {}).userId) || '';

const httpJson = (statusCode, obj) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json;charset=UTF-8', 'Access-Control-Allow-Origin': PAGE_ORIGIN },
  body: JSON.stringify(obj)
});

const sendToTelegram = async (png, caption, extraText) => {
  const api = 'https://api.telegram.org/bot' + process.env.TELEGRAM_BOT_TOKEN;
  const fd = new FormData();
  fd.append('chat_id', process.env.TELEGRAM_CHAT_ID);
  fd.append('caption', caption);
  fd.append('photo', new Blob([png], { type: 'image/png' }), 'lavagna.png');
  const r = await fetch(api + '/sendPhoto', { method: 'POST', body: fd });
  if (!r.ok) throw new Error('Telegram sendPhoto ' + r.status + ': ' + (await r.text()).slice(0, 200));
  if (extraText) {
    const r2 = await fetch(api + '/sendMessage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: process.env.TELEGRAM_CHAT_ID, text: extraText.slice(0, 4000) })
    });
    if (!r2.ok) throw new Error('Telegram sendMessage ' + r2.status);
  }
};

// Didascalia: data, pagina, testo dettato (se troppo lungo va in un messaggio a parte)
export const buildCaption = (page, texts, now = new Date()) => {
  const when = now.toLocaleString('it-IT', { timeZone: 'Europe/Rome', dateStyle: 'short', timeStyle: 'short' });
  const head = 'Lavagna del ' + when + (page ? ' (pagina ' + page + ')' : '');
  const list = (texts || []).map((t) => '• ' + t).join('\n');
  if (!list) return { caption: head, extra: null };
  const full = head + '\n\nTesto dettato:\n' + list;
  return full.length <= 1024 ? { caption: full, extra: null } : { caption: head, extra: 'Testo dettato:\n' + list };
};

const handleSendUpload = async (event) => {
  if (!telegramConfigured()) return httpJson(503, { error: 'Telegram non configurato' });
  let data;
  try {
    const raw = Buffer.from(event.body || '', event.isBase64Encoded ? 'base64' : 'utf8').toString('utf8');
    data = JSON.parse(raw);
  } catch (e) {
    return httpJson(400, { error: 'richiesta non valida' });
  }
  if (!checkSendToken(data.token)) return httpJson(403, { error: 'permesso scaduto, riprova' });

  const prefix = 'data:image/png;base64,';
  if (typeof data.image !== 'string' || !data.image.startsWith(prefix)) return httpJson(400, { error: 'immagine non valida' });
  const png = Buffer.from(data.image.slice(prefix.length), 'base64');
  const isPng = png.length > 8 && png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (!isPng || png.length > MAX_IMAGE_BYTES) return httpJson(400, { error: 'immagine non valida o troppo grande' });

  const texts = Array.isArray(data.texts) ? data.texts.filter((t) => typeof t === 'string').slice(0, 100) : [];
  const page = typeof data.page === 'string' ? data.page.slice(0, 10) : '';
  let { caption, extra } = buildCaption(page, texts);
  if (!process.env.OWNER_USER_ID && typeof data.userHint === 'string') {
    const hint = '\n\nPer permettere l\'invio solo a te, in Lambda imposta OWNER_USER_ID = ' + data.userHint;
    extra = (extra ? extra : '') + hint;
  }
  try {
    await sendToTelegram(png, caption, extra && extra.trim());
  } catch (e) {
    console.log('Invio Telegram fallito:', e.message);
    return httpJson(502, { error: 'Telegram non ha accettato l\'invio' });
  }
  return httpJson(200, { ok: true });
};

// Comando per la pagina: permesso + indirizzo a cui caricare l'immagine
const sendCommand = (event) => {
  const cmd = { action: 'send', token: makeSendToken(), url: selfSendUrl };
  if (!process.env.OWNER_USER_ID) cmd.userHint = userIdOf(event); // solo finché non è configurato
  return cmd;
};

// Chi può inviare: se OWNER_USER_ID è impostato, solo quell'utente
const canSend = (event) => {
  if (!telegramConfigured() || !selfSendUrl) return false;
  const owner = process.env.OWNER_USER_ID;
  return !owner || owner === userIdOf(event);
};

// Punto d'ingresso: funziona sia come trigger Alexa diretto sia via Function URL (HTTPS).
export const handler = async (event) => {
  const isHttp = event && event.requestContext && event.body !== undefined;
  if (!isHttp) return handleAlexa(event);

  if (!selfSendUrl && event.requestContext.domainName) {
    selfSendUrl = 'https://' + event.requestContext.domainName + '/send';
  }
  // Caricamento dell'immagine dalla pagina (non è una richiesta di Alexa: niente firma, serve il permesso)
  if ((event.rawPath || '').replace(/\/+$/, '') === '/send') {
    return handleSendUpload(event);
  }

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

    case 'Alexa.Presentation.HTML.Message': {
      const msg = request.message || {};
      // all'apertura la pagina chiede se mostrare il pulsante di invio
      if (msg.type === 'hello') return toPage({ action: 'capabilities', send: canSend(event) });
      // pulsante "invia" toccato sulla lavagna
      if (msg.type === 'requestSend') {
        return canSend(event)
          ? toPage(sendCommand(event))
          : toPage({ action: 'sendUnavailable' });
      }
      // keepalive dalla pagina mentre si disegna
      return reply();
    }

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
      if (name === 'InviaIntent') {
        if (!canSend(event)) {
          console.log('Invio non disponibile. Configurato:', telegramConfigured(), 'URL:', !!selfSendUrl);
          return toPage({ action: 'none' }, 'L\'invio su Telegram non è disponibile.');
        }
        const message = sendCommand(event);
        if (!event.session || event.session.new) {
          if (!supported['Alexa.Presentation.HTML']) {
            return reply({ speech: 'La lavagna funziona solo su un dispositivo Echo con schermo.', end: true });
          }
          return reply({
            speech: 'Invio la lavagna su Telegram.',
            directives: [{
              type: 'Alexa.Presentation.HTML.Start',
              request: { uri: WEB_APP_URL, method: 'GET' },
              configuration: { timeoutInSeconds: TIMEOUT_SECONDS },
              data: message
            }]
          });
        }
        return toPage(message, 'Invio la lavagna su Telegram.');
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
