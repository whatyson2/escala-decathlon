// ============================================================================
// Push (FCM) de pedidos de exclusão de Clube/Plus para o Whatyson
// ----------------------------------------------------------------------------
// ONDE COLAR: no projeto Apps Script que já atende o registros.html
// (RegisClubePlus), como um arquivo novo chamado PushPedidosExclusao.gs.
//
// PASSOS (uma vez só):
// 1. No doPost que já existe, logo depois de ler o payload, adicione:
//      if (payload.action === 'notifyDeleteRequest') {
//        return handleNotifyDeleteRequest_(payload);
//      }
// 2. No console do Firebase: Configurações do projeto > Contas de serviço >
//    Gerar nova chave privada. Baixe o JSON da conta de serviço.
// 3. Neste Apps Script: Configurações do projeto > Propriedades do script >
//    adicionar propriedade FIREBASE_SERVICE_ACCOUNT_JSON com o conteúdo
//    inteiro desse JSON. NUNCA coloque esse JSON no GitHub nem no HTML.
// 4. Implantar > Gerenciar implantações > editar > Nova versão > Implantar
//    (a URL /exec continua a mesma).
// 5. Opcional: rode a função testarPushPedidosExclusao() aqui no editor para
//    mandar um push de teste para os aparelhos já ativados.
//
// COMO FUNCIONA: o registros.html, ao criar um pedido em pedidos_exclusao,
// chama esta ponte com o pedidoId. Aqui conferimos no Firestore se o pedido
// existe e ainda não foi avisado (pushNotifiedAt), lemos os tokens da coleção
// fcm_tokens e enviamos pela API FCM HTTP v1. Pedido repetido não gera push
// repetido, e token inválido é apagado.
// ============================================================================

var PUSH_APP_URL_ = 'https://whatyson2.github.io/escala-decathlon/index.html?pedidos=exclusao';

// Notificação: icon (à direita do título) é a foto de quem pediu a
// exclusão (sem foto, cai no ícone da escala 📅). Badge é o ícone pequeno
// monocromático da barra de status. O ícone à esquerda da notificação é o
// do app que posta: com a página instalada como app (manifest.webmanifest)
// aparece o ícone da escala; sem instalar, o Android mostra o do Chrome e
// nenhum campo do push troca isso. Sem imagem grande.
// Arquivos hospedados no Supabase (bucket Escala, pasta Perfis).
var PUSH_BADGE_URL_ = 'https://gndnhhtpepjfatniboia.supabase.co/storage/v1/object/public/Escala/Perfis/badge-escala-96.png';
// Reserva do icon quando quem pediu não tem foto hospedada.
var PUSH_ICON_URL_ = 'https://gndnhhtpepjfatniboia.supabase.co/storage/v1/object/public/Escala/Perfis/icone-escala.png';

function handleNotifyDeleteRequest_(payload) {
  try {
    var result = notifyDeleteRequestPush_(String((payload && payload.pedidoId) || ''));
    return pushJsonOutput_(result);
  } catch (err) {
    return pushJsonOutput_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function notifyDeleteRequestPush_(pedidoId) {
  if (!/^[A-Za-z0-9_-]+$/.test(pedidoId)) {
    return { ok: false, reason: 'pedidoId-invalido' };
  }
  var sa = getPushServiceAccount_();
  var accessToken = getPushAccessToken_(sa);

  var pedido = firestoreGetDoc_(accessToken, sa.project_id, 'pedidos_exclusao/' + pedidoId);
  if (!pedido) return { ok: false, reason: 'pedido-nao-encontrado' };
  var fields = pedido.fields || {};
  if (fields.pushNotifiedAt) return { ok: true, reason: 'ja-avisado' };

  var tokens = listPushTokens_(accessToken, sa.project_id);
  if (!tokens.length) return { ok: false, reason: 'sem-token-ativado' };

  var requestedBy = fsString_(fields, 'requestedBy') || 'Um colaborador';
  var category = fsString_(fields, 'category') === 'plus' ? 'Plus' : 'Clube';
  var collaboratorName = fsString_(fields, 'collaboratorName');
  var data = {
    title: 'Pedido de exclusão',
    body: requestedBy + ' pediu para excluir um registro de ' + category +
      (collaboratorName ? ' de ' + collaboratorName : '') +
      '. Toque para aprovar ou recusar.',
    tag: 'pedido-exclusao-' + pedidoId,
    pedidoId: pedidoId,
    url: PUSH_APP_URL_,
    badge: PUSH_BADGE_URL_,
    icon: PUSH_ICON_URL_,
  };

  // Foto pequena de quem pediu, ao lado do texto (icon). Só entra se a
  // fotoPerfil for uma URL pública https; foto em base64 não cabe no
  // payload do push. Sem foto, fica o ícone da escala. Sem imagem grande.
  var fotoUrl = requesterPhotoUrl_(accessToken, sa.project_id, fields);
  if (fotoUrl) {
    data.icon = fotoUrl;
  }

  var sent = sendPushToTokens_(accessToken, sa.project_id, tokens, data);

  // Marca o pedido como avisado para não enviar de novo.
  firestorePatchDoc_(accessToken, sa.project_id, 'pedidos_exclusao/' + pedidoId, {
    pushNotifiedAt: { timestampValue: new Date().toISOString() },
    pushSentCount: { integerValue: String(sent) },
  }, ['pushNotifiedAt', 'pushSentCount']);

  return { ok: true, sent: sent };
}

// URL pública da foto de quem pediu a exclusão, ou '' se não houver.
// Procura o documento do colaborador pelo ID/matrícula gravados no pedido.
function requesterPhotoUrl_(accessToken, projectId, pedidoFields) {
  var ids = [
    fsString_(pedidoFields, 'requestedById'),
    fsString_(pedidoFields, 'requestedByMatricula'),
  ];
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

// Rode manualmente no editor do Apps Script para testar o push.
function testarPushPedidosExclusao() {
  var sa = getPushServiceAccount_();
  var accessToken = getPushAccessToken_(sa);
  var tokens = listPushTokens_(accessToken, sa.project_id);
  var sent = sendPushToTokens_(accessToken, sa.project_id, tokens, {
    title: 'Teste de notificação',
    body: 'Push de pedidos de exclusão funcionando neste aparelho.',
    tag: 'pedido-exclusao-teste',
    pedidoId: 'teste',
    url: PUSH_APP_URL_,
    badge: PUSH_BADGE_URL_,
    icon: PUSH_ICON_URL_,
  });
  Logger.log('Tokens encontrados: %s | pushes enviados: %s', tokens.length, sent);
  return sent;
}

function sendPushToTokens_(accessToken, projectId, tokens, data) {
  var sent = 0;
  tokens.forEach(function (entry) {
    var res = UrlFetchApp.fetch(
      'https://fcm.googleapis.com/v1/projects/' + projectId + '/messages:send',
      {
        method: 'post',
        contentType: 'application/json',
        headers: { Authorization: 'Bearer ' + accessToken },
        payload: JSON.stringify({
          message: {
            token: entry.token,
            data: data,
            webpush: { headers: { Urgency: 'high', TTL: '86400' } },
          },
        }),
        muteHttpExceptions: true,
      }
    );
    var status = res.getResponseCode();
    var text = res.getContentText() || '';
    if (status >= 200 && status < 300) {
      sent++;
    } else if (status === 404 || text.indexOf('UNREGISTERED') !== -1 ||
               text.indexOf('registration-token-not-registered') !== -1) {
      // Aparelho desinstalou/revogou: limpa o token morto.
      firestoreDeleteDocByName_(accessToken, entry.name);
    } else {
      Logger.log('FCM recusou um envio (HTTP %s): %s', status, text);
    }
  });
  return sent;
}

function listPushTokens_(accessToken, projectId) {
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
    var owner = fsString_(fields, 'owner');
    var enabled = !(fields.enabled && fields.enabled.booleanValue === false);
    if (token && owner === 'whatyson' && enabled) {
      out.push({ token: token, name: doc.name });
    }
  });
  return out;
}

function firestoreGetDoc_(accessToken, projectId, path) {
  var url = 'https://firestore.googleapis.com/v1/projects/' + projectId +
    '/databases/(default)/documents/' + path;
  var res = UrlFetchApp.fetch(url, {
    headers: { Authorization: 'Bearer ' + accessToken },
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() === 404) return null;
  if (res.getResponseCode() !== 200) {
    throw new Error('Firestore GET ' + path + ' HTTP ' + res.getResponseCode());
  }
  return JSON.parse(res.getContentText() || '{}');
}

function firestorePatchDoc_(accessToken, projectId, path, fields, maskFields) {
  var url = 'https://firestore.googleapis.com/v1/projects/' + projectId +
    '/databases/(default)/documents/' + path + '?' +
    maskFields.map(function (f) {
      return 'updateMask.fieldPaths=' + encodeURIComponent(f);
    }).join('&');
  UrlFetchApp.fetch(url, {
    method: 'patch',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + accessToken },
    payload: JSON.stringify({ fields: fields }),
    muteHttpExceptions: true,
  });
}

function firestoreDeleteDocByName_(accessToken, docName) {
  if (!docName) return;
  UrlFetchApp.fetch('https://firestore.googleapis.com/v1/' + docName, {
    method: 'delete',
    headers: { Authorization: 'Bearer ' + accessToken },
    muteHttpExceptions: true,
  });
}

function fsString_(fields, name) {
  return fields && fields[name] && fields[name].stringValue
    ? String(fields[name].stringValue)
    : '';
}

function getPushServiceAccount_() {
  var raw = PropertiesService.getScriptProperties()
    .getProperty('FIREBASE_SERVICE_ACCOUNT_JSON');
  if (!raw) {
    throw new Error('Falta a propriedade FIREBASE_SERVICE_ACCOUNT_JSON nas Propriedades do script.');
  }
  var sa = JSON.parse(raw);
  if (!sa.client_email || !sa.private_key || !sa.project_id) {
    throw new Error('JSON da conta de serviço incompleto (client_email/private_key/project_id).');
  }
  return sa;
}

function getPushAccessToken_(sa) {
  var cache = CacheService.getScriptCache();
  var cached = cache.get('fcm_access_token');
  if (cached) return cached;

  var now = Math.floor(Date.now() / 1000);
  var header = { alg: 'RS256', typ: 'JWT' };
  var claim = {
    iss: sa.client_email,
    sub: sa.client_email,
    aud: 'https://oauth2.googleapis.com/token',
    scope: 'https://www.googleapis.com/auth/firebase.messaging ' +
           'https://www.googleapis.com/auth/datastore',
    iat: now,
    exp: now + 3600,
  };
  var unsigned = base64Url_(JSON.stringify(header)) + '.' + base64Url_(JSON.stringify(claim));
  var signature = Utilities.computeRsaSha256Signature(unsigned, sa.private_key);
  var jwt = unsigned + '.' + Utilities.base64EncodeWebSafe(signature).replace(/=+$/, '');

  var res = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
    method: 'post',
    contentType: 'application/x-www-form-urlencoded',
    payload: {
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    },
    muteHttpExceptions: true,
  });
  var json = JSON.parse(res.getContentText() || '{}');
  if (!json.access_token) {
    throw new Error('Não consegui o token Google: HTTP ' + res.getResponseCode());
  }
  cache.put('fcm_access_token', json.access_token, 3000);
  return json.access_token;
}

function base64Url_(text) {
  return Utilities.base64EncodeWebSafe(text).replace(/=+$/, '');
}

function pushJsonOutput_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
