// ============================================================================
// Push (FCM) do campo minado para o MGT (gerentes/DL) e para o Whatyson
// ----------------------------------------------------------------------------
// ONDE COLAR: no projeto Apps Script que já atende o registros.html
// (RegisClubePlus), como um arquivo novo chamado PushCampoMinado.gs.
// Ele reaproveita as funções do PushPedidosExclusao.gs (conta de serviço,
// tokens, envio FCM), então esse arquivo precisa continuar no projeto.
//
// PASSOS (uma vez só):
// 1. No doPost que já existe, junto do trecho do notifyDeleteRequest,
//    adicione:
//      if (action === 'notifyCampoMinado') {
//        return handleNotifyCampoMinado_(body);
//      }
//    (Se no seu doPost a variável se chamar payload em vez de body,
//    troque body por payload na chamada.)
// 2. Implantar > Gerenciar implantações > editar > Nova versão > Implantar
//    (a URL /exec continua a mesma).
// 3. Opcional: rode testarPushCampoMinado() aqui no editor para mandar um
//    push de teste para os aparelhos do MGT já ativados.
//
// COMO FUNCIONA: o registros.html, ao cadastrar um Plus acima de
// R$ 270,00, cria um aviso na coleção campo_minado do Firestore e chama
// esta ponte com o avisoId. Aqui conferimos se o aviso existe e ainda não
// foi avisado (pushNotifiedAt), lemos os tokens de fcm_tokens de quem
// está cadastrado como gerente/DL (cargo Gerente, DL ou MGT, ou
// seção/setor Gerente, Gerência ou MGT) e do Whatyson, e enviamos pela
// API FCM HTTP v1. Gerente novo cadastrado assim já recebe, sem mudar
// este arquivo. Tocando na
// notificação, o MGT abre o sino do app e marca se a tentativa já foi
// feita ou não. Aviso repetido não gera push repetido.
// ============================================================================

var CAMPO_MINADO_APP_URL_ = 'https://whatyson2.github.io/escala-decathlon/index.html?campo-minado=1';
// Whatyson sempre recebe; o MGT vem do cadastro em colaboradores.
var CAMPO_MINADO_OWNERS_FIXOS_ = ['whatyson'];

function handleNotifyCampoMinado_(payload) {
  try {
    var result = notifyCampoMinadoPush_(String((payload && payload.avisoId) || ''));
    return pushJsonOutput_(result);
  } catch (err) {
    return pushJsonOutput_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function notifyCampoMinadoPush_(avisoId) {
  if (!/^[A-Za-z0-9_-]+$/.test(avisoId)) {
    return { ok: false, reason: 'avisoId-invalido' };
  }
  var sa = getPushServiceAccount_();
  var accessToken = getPushAccessToken_(sa);

  var aviso = firestoreGetDoc_(accessToken, sa.project_id, 'campo_minado/' + avisoId);
  if (!aviso) return { ok: false, reason: 'aviso-nao-encontrado' };
  var fields = aviso.fields || {};
  if (fields.pushNotifiedAt) return { ok: true, reason: 'ja-avisado' };

  var tokens = listCampoMinadoTokens_(accessToken, sa.project_id);
  if (!tokens.length) return { ok: false, reason: 'sem-token-mgt-ativado' };

  var collaboratorName = fsString_(fields, 'collaboratorName') || 'Um colaborador';
  // Nome curto igual ao perfil: primeiro nome + sobrenome.
  collaboratorName = collaboratorName.trim().split(/\s+/).slice(0, 2).join(' ');
  var saleValue = fsNumber_(fields, 'saleValue');
  // Plus acima de R$ 270,00 = 1 tentativa; acima de R$ 1.500,00 = 2.
  var tentativas = fsNumber_(fields, 'tentativas') || (saleValue > 1500 ? 2 : 1);
  var data = {
    tipo: 'campo-minado',
    title: '💣 Campo minado',
    body: collaboratorName + (tentativas > 1
        ? ' tem ' + tentativas + ' tentativas no campo minado'
        : ' tem uma tentativa no campo minado') +
      (saleValue > 0 ? ' (Plus de ' + formatBrl_(saleValue) + ')' : '') +
      (tentativas > 1
        ? '. Toque para marcar se as tentativas já foram feitas.'
        : '. Toque para marcar se a tentativa já foi feita.'),
    tag: 'campo-minado-' + avisoId,
    avisoId: avisoId,
    url: CAMPO_MINADO_APP_URL_,
    badge: PUSH_BADGE_URL_,
    icon: PUSH_ICON_URL_,
  };

  // Foto pequena de quem tem a tentativa, ao lado do texto (icon).
  var fotoUrl = campoMinadoPhotoUrl_(accessToken, sa.project_id, fields);
  if (fotoUrl) {
    data.icon = fotoUrl;
  }

  var sent = sendPushToTokens_(accessToken, sa.project_id, tokens, data);

  firestorePatchDoc_(accessToken, sa.project_id, 'campo_minado/' + avisoId, {
    pushNotifiedAt: { timestampValue: new Date().toISOString() },
    pushSentCount: { integerValue: String(sent) },
  }, ['pushNotifiedAt', 'pushSentCount']);

  return { ok: true, sent: sent };
}

function campoMinadoNorm_(value) {
  return String(value || '').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

// Donos que recebem o push: Whatyson + quem está cadastrado como
// gerente/DL em colaboradores (cargo Gerente, DL ou MGT, ou
// seção/setor Gerente, Gerência ou MGT). Gerente novo entra sozinho.
function campoMinadoOwners_(accessToken, projectId) {
  var owners = CAMPO_MINADO_OWNERS_FIXOS_.slice();
  var url = 'https://firestore.googleapis.com/v1/projects/' + projectId +
    '/databases/(default)/documents/colaboradores?pageSize=100';
  var res = UrlFetchApp.fetch(url, {
    headers: { Authorization: 'Bearer ' + accessToken },
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) return owners;
  var json = JSON.parse(res.getContentText() || '{}');
  (json.documents || []).forEach(function (doc) {
    var fields = doc.fields || {};
    var cargo = campoMinadoNorm_(fsString_(fields, 'cargo'));
    var secao = campoMinadoNorm_(fsString_(fields, 'secao') || fsString_(fields, 'setor'));
    var ehMgt = cargo === 'dl' || cargo === 'mgt' ||
      cargo.indexOf('gerente') !== -1 || cargo.indexOf('gerencia') !== -1 ||
      secao === 'mgt' || secao === 'dl' || secao.indexOf('gerente') !== -1 ||
      secao.indexOf('gerencia') !== -1;
    if (!ehMgt) return;
    var username = campoMinadoNorm_(fsString_(fields, 'username'));
    var nome = campoMinadoNorm_(fsString_(fields, 'nomeCompleto') || fsString_(fields, 'name'));
    [username, nome.split(/\s+/)[0]].forEach(function (key) {
      if (key && owners.indexOf(key) === -1) owners.push(key);
    });
  });
  return owners;
}

// Tokens ativados do MGT e do Whatyson em fcm_tokens.
function listCampoMinadoTokens_(accessToken, projectId) {
  var owners = campoMinadoOwners_(accessToken, projectId);
  var url = 'https://firestore.googleapis.com/v1/projects/' + projectId +
    '/databases/(default)/documents/fcm_tokens?pageSize=100';
  var res = UrlFetchApp.fetch(url, {
    headers: { Authorization: 'Bearer ' + accessToken },
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) return [];
  var json = JSON.parse(res.getContentText() || '{}');
  var out = [];
  (json.documents || []).forEach(function (doc) {
    var fields = doc.fields || {};
    var token = fsString_(fields, 'token');
    var owner = campoMinadoNorm_(fsString_(fields, 'owner'));
    var enabled = !(fields.enabled && fields.enabled.booleanValue === false);
    if (token && owners.indexOf(owner) !== -1 && enabled) {
      out.push({ token: token, name: doc.name });
    }
  });
  return out;
}

// URL pública da foto de quem tem a tentativa, ou '' se não houver.
function campoMinadoPhotoUrl_(accessToken, projectId, avisoFields) {
  var ids = [fsString_(avisoFields, 'matricula')];
  for (var i = 0; i < ids.length; i++) {
    var id = String(ids[i] || '').trim();
    if (!/^[A-Za-z0-9_-]+$/.test(id)) continue;
    var doc = null;
    try {
      doc = firestoreGetDoc_(accessToken, projectId, 'colaboradores/' + id);
    } catch (err) {
      doc = null;
    }
    if (!doc) continue;
    var foto = fsString_(doc.fields || {}, 'fotoPerfil').trim();
    if (/^https:\/\/[^\s]+$/.test(foto) && foto.length <= 500 &&
        !/\.(mp4|webm|mov)(\?|$)/i.test(foto)) {
      return foto;
    }
    return '';
  }
  return '';
}

function fsNumber_(fields, name) {
  var f = fields && fields[name];
  if (!f) return 0;
  if (f.doubleValue !== undefined) return Number(f.doubleValue) || 0;
  if (f.integerValue !== undefined) return Number(f.integerValue) || 0;
  return 0;
}

function formatBrl_(value) {
  return 'R$ ' + Number(value || 0).toFixed(2)
    .replace('.', ',')
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

// Rode manualmente no editor do Apps Script para testar o push do MGT.
function testarPushCampoMinado() {
  var sa = getPushServiceAccount_();
  var accessToken = getPushAccessToken_(sa);
  var tokens = listCampoMinadoTokens_(accessToken, sa.project_id);
  var sent = sendPushToTokens_(accessToken, sa.project_id, tokens, {
    tipo: 'campo-minado',
    title: '💣 Campo minado (teste)',
    body: 'Push do campo minado funcionando neste aparelho do MGT.',
    tag: 'campo-minado-teste',
    avisoId: 'teste',
    url: CAMPO_MINADO_APP_URL_,
    badge: PUSH_BADGE_URL_,
    icon: PUSH_ICON_URL_,
  });
  Logger.log('Tokens do MGT encontrados: %s | pushes enviados: %s', tokens.length, sent);
  return sent;
}
