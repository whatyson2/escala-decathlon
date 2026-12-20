// ============================================================================
// Push (FCM) dos cards de turnos e folgas juntos da tela Equipe
// ----------------------------------------------------------------------------
// ONDE COLAR: no mesmo projeto Apps Script do PushPedidosExclusao.gs
// (RegisClubePlus), como arquivo chamado PushFolgaTurno.gs. Se a versão
// anterior deste arquivo já estiver colada, substitua o conteúdo inteiro
// por esta versão. Este arquivo reaproveita as funções de envio/tokens/
// foto do PushPedidosExclusao.gs — os dois arquivos precisam estar no
// projeto.
//
// PASSOS (uma vez só):
// 1. Cole este arquivo no projeto RegisClubePlus (o PushPedidosExclusao.gs
//    continua lá, sem mexer; a propriedade FIREBASE_SERVICE_ACCOUNT_JSON
//    que já existe é a mesma usada aqui).
// 2. Rode a função instalarAvisosFolgaTurno() aqui no editor e autorize
//    o que o Google pedir (planilha Projeto Escala, gatilhos e rede).
//    Ela cria os dois gatilhos de tempo: véspera por volta das 20h30
//    (sobre amanhã) e manhã por volta das 8h (sobre hoje), horário de
//    São Paulo. Rodar de novo não duplica gatilho: ela apaga os antigos
//    deste aviso antes de criar.
// 3. Não precisa implantar nova versão: gatilho de tempo roda direto do
//    projeto, sem passar pela URL /exec.
// 4. Opcional: rode testarPushFolgaTurno() para receber um push de teste
//    marcado como teste, e conferirFolgaTurnoAgora() para ver no log os
//    cards de hoje/amanhã, sem enviar nada.
//
// LÓGICAS — exatamente as dos cards da tela Equipe:
// 1. Whatyson & Sabrinna • Fechamentos Juntos: os dois em F ou PF.
// 2. Silvia Nascimento • Fech./Interm. → Abertura: Silvia em F, PF ou I
//    num dia e em A, A1, A2 ou PA no dia seguinte. O aviso da véspera sai
//    na noite do dia de fechamento/intermediário ("abre amanhã") e o da
//    manhã sai no dia da abertura ("abre hoje").
// 3. Whatyson & Silvia • Folgas Juntos: os dois em FG ou FF.
// 4. Whatyson & Viviane • Folgas Juntos: os dois em FG ou FF.
// 5. Whatyson & Viviane • Turnos Juntos: mesmo código de trabalho dos
//    dois (FG, FF, FR, AT, VG e "-" não contam) ou par de fechamento
//    F/PF dos dois (inclui PF + Fechamento). A + PA, por exemplo, não
//    conta: só código igual ou os dois no fechamento.
// 6. Whatyson, Silvia & Sabrinna • Folgas Juntos: os três em FG ou FF.
//
// COMO FUNCIONA: nos horários dos gatilhos, lê a aba "Backup Atualizado"
// da planilha Projeto Escala e avalia os 6 cards para o dia alvo
// (amanhã, na véspera; hoje, de manhã). Havendo card verdadeiro, manda UM
// push por pessoa envolvida que ativou a notificação no app (coleção
// fcm_tokens, owner = whatyson/viviane/silvia/sabrinna), listando só os
// cards daquela pessoa, com texto para quem recebe, foto pequena à
// direita da outra pessoa envolvida e badge da escala — igual ao push
// de pedido de exclusão (esse continua só para o Whatyson).
// Quem recebe o quê:
// - Whatyson: todos os 6 cards.
// - Viviane: Folgas Juntos e Turnos Juntos com o Whatyson.
// - Silvia: Folgas Juntos com o Whatyson, folga dos três e o
//   Fech./Interm. → Abertura dela.
// - Sabrinna: Fechamentos Juntos com o Whatyson e folga dos três.
// Para elas ativarem: abrir a página, instalar o app pelo menu do
// Chrome, entrar com o login delas, tocar no botão de notificações no
// menu do app e permitir. Sem card verdadeiro para a pessoa, nenhum
// push para ela. Cada aviso (véspera/dia + data + pessoa) só sai uma
// vez: fica marcado nas Propriedades do script.
// ============================================================================

var FOLGA_PLANILHA_ID_ = '1iIKhxwRci_G48hLU4idDUJVp7_0ecPD9KjmUe7eqKpw'; // Projeto Escala
var FOLGA_ABA_ = 'Backup Atualizado';
var FOLGA_TZ_ = 'America/Sao_Paulo';
var FOLGA_APP_URL_ = 'https://whatyson2.github.io/escala-decathlon/index.html';
// Pessoas dos cards: nome exibido, trechos procurados na coluna B da
// escala e no nome do documento em colaboradores (para a foto).
// Sílvia: prefere "Silvia Nascimento", como o app; Sabrinna aceita a
// grafia "Sabrina", como o app.
var FOLGA_PESSOAS_ = [
  { chave: 'whatyson', nome: 'Whatyson', buscas: ['WHATYSON'], id: '50374' },
  { chave: 'viviane', nome: 'Viviane', buscas: ['VIVIANE'], id: '31734' },
  { chave: 'silvia', nome: 'Silvia', buscas: ['SILVIA NASCIMENTO', 'SILVIA'], id: '' },
  { chave: 'sabrinna', nome: 'Sabrinna', buscas: ['SABRINNA', 'SABRINA'], id: '' },
];

function pessoaFolga_(chave) {
  for (var i = 0; i < FOLGA_PESSOAS_.length; i++) {
    if (FOLGA_PESSOAS_[i].chave === chave) return FOLGA_PESSOAS_[i];
  }
  return null;
}

// ----------------------------------------------------------------------------
// Instalação (rodar uma vez no editor)
// ----------------------------------------------------------------------------
function instalarAvisosFolgaTurno() {
  // Apaga gatilhos antigos deste aviso para não duplicar ao rodar de novo.
  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    var fn = trigger.getHandlerFunction();
    if (fn === 'avisarFolgaTurnoVespera' || fn === 'avisarFolgaTurnoDia') {
      ScriptApp.deleteTrigger(trigger);
    }
  });

  // Gatilho de tempo usa o fuso do projeto; compensa a diferença para os
  // horários valerem em America/Sao_Paulo mesmo se o projeto estiver em
  // outro fuso.
  var vespera = horaNoFusoDoProjeto_(20);
  var manha = horaNoFusoDoProjeto_(8);

  ScriptApp.newTrigger('avisarFolgaTurnoVespera')
    .timeBased().everyDays(1).atHour(vespera).nearMinute(30).create();
  ScriptApp.newTrigger('avisarFolgaTurnoDia')
    .timeBased().everyDays(1).atHour(manha).nearMinute(0).create();

  Logger.log('Gatilhos criados: véspera ~20h30 e manhã ~8h (America/Sao_Paulo). ' +
    'Fuso do projeto: %s', Session.getScriptTimeZone());
  // Confere o acesso à planilha já na instalação, para a autorização
  // aparecer agora e não falhar calado no primeiro gatilho.
  var leitura = lerCodigosDoDia_(dataAlvo_(0));
  Logger.log('Leitura de hoje ok. %s',
    FOLGA_PESSOAS_.map(function (pessoa) {
      return pessoa.nome + ': ' + (leitura[pessoa.chave] || '(sem código)');
    }).join(' | '));
}

// Converte uma hora de America/Sao_Paulo para a hora equivalente no fuso
// do projeto Apps Script (para o gatilho disparar na hora certa).
function horaNoFusoDoProjeto_(horaSaoPaulo) {
  var agora = new Date();
  var horaSP = parseInt(Utilities.formatDate(agora, FOLGA_TZ_, 'H'), 10);
  var horaProjeto = parseInt(
    Utilities.formatDate(agora, Session.getScriptTimeZone(), 'H'), 10);
  var diff = horaProjeto - horaSP;
  return ((horaSaoPaulo + diff) % 24 + 24) % 24;
}

// ----------------------------------------------------------------------------
// Gatilhos
// ----------------------------------------------------------------------------
function avisarFolgaTurnoVespera() {
  avisarFolgaTurno_('vespera', 1);
}

function avisarFolgaTurnoDia() {
  avisarFolgaTurno_('dia', 0);
}

function avisarFolgaTurno_(periodo, diasAFrente) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return; // outra execução já está cuidando
  try {
    var alvo = dataAlvo_(diasAFrente);
    var anterior = dataAlvo_(diasAFrente - 1);
    var props = PropertiesService.getScriptProperties();

    var leituras = lerCodigosDosDias_([anterior, alvo]);
    var codigosAlvo = leituras[alvo.chave];
    if (!codigosAlvo) {
      throw new Error('Coluna do dia ' + alvo.chave + ' não encontrada em ' + FOLGA_ABA_ + '.');
    }
    // Dia anterior só é necessário para o card da Silvia; se a coluna
    // não existir na planilha, esse card simplesmente não dispara.
    var codigosAnterior = leituras[anterior.chave] || null;

    var cards = avaliarCards_(codigosAlvo, codigosAnterior, periodo);
    if (!cards.length) return; // sem card verdadeiro, nenhum push

    // Um aviso por pessoa envolvida, só com os cards dela. A marcação
    // é por pessoa/período/data: quem ainda não ativou a notificação
    // não fica marcado e recebe no próximo período se ativar até lá.
    montarAvisosFolgaTurno_(cards, periodo).forEach(function (aviso) {
      var chave = 'folga_turno_avisado_' + periodo + '_' + alvo.chave +
        '_' + aviso.pessoa;
      if (props.getProperty(chave)) return; // já avisou esta pessoa
      var sent = enviarPushFolgaTurno_({
        title: 'Escala Decathlon',
        body: aviso.body,
        tag: 'folga-turno-' + periodo + '-' + alvo.chave + '-' + aviso.pessoa,
        tipo: 'folga-turno',
        destinatario: aviso.pessoa,
        url: FOLGA_APP_URL_,
        badge: PUSH_BADGE_URL_,
        icon: PUSH_ICON_URL_,
      }, pessoaFolga_(aviso.fotoChave), aviso.pessoa);
      if (sent > 0) {
        props.setProperty(chave,
          aviso.cards.map(function (card) { return card.chave; }).join(',') +
          '|' + new Date().toISOString());
      }
      Logger.log('Aviso %s (%s) para %s: %s | pushes enviados: %s',
        periodo, alvo.chave, aviso.pessoa, aviso.body, sent);
    });
  } finally {
    lock.releaseLock();
  }
}

// Agrupa os cards verdadeiros por pessoa envolvida, na ordem Whatyson,
// Viviane, Silvia, Sabrinna. Retorna [{ pessoa, cards, body, fotoChave }]
// com o texto já ajustado para quem recebe e a foto da outra pessoa
// envolvida (para o Whatyson, a foto do primeiro card, como antes).
function montarAvisosFolgaTurno_(cards, periodo) {
  var quando = periodo === 'vespera' ? 'Amanhã' : 'Hoje';
  var avisos = [];
  FOLGA_PESSOAS_.forEach(function (pessoa) {
    var cardsPessoa = cards.filter(function (card) {
      return card.envolvidos.indexOf(pessoa.chave) !== -1;
    });
    if (!cardsPessoa.length) return;
    avisos.push({
      pessoa: pessoa.chave,
      cards: cardsPessoa,
      body: quando + ': ' + cardsPessoa.map(function (card) {
        return card.textos[pessoa.chave] || card.texto;
      }).join(' '),
      fotoChave: cardsPessoa[0].fotoPorDestinatario[pessoa.chave] || '',
    });
  });
  return avisos;
}

// Envia o push com a foto pequena da outra pessoa envolvida (icon),
// reaproveitando o envio do PushPedidosExclusao.gs. Os tokens são os do
// destinatário (owner em fcm_tokens); o push de exclusão continua lendo
// só os tokens do Whatyson, sem mudar.
function enviarPushFolgaTurno_(data, pessoaFoto, destinatarioChave) {
  var sa = getPushServiceAccount_();
  var accessToken = getPushAccessToken_(sa);
  var fotoUrl = fotoPessoaUrl_(accessToken, sa.project_id, pessoaFoto);
  if (fotoUrl) data.icon = fotoUrl;
  var tokens = listPushTokensForOwner_(
    accessToken, sa.project_id, destinatarioChave || 'whatyson');
  if (!tokens.length) {
    Logger.log('Nenhum aparelho de %s com notificação ativada.',
      destinatarioChave || 'whatyson');
    return 0;
  }
  return sendPushToTokens_(accessToken, sa.project_id, tokens, data);
}

// Tokens ativados de uma pessoa (owner em fcm_tokens), sem repetir o
// mesmo token. Token inválido é apagado no envio, como no push de
// exclusão.
function listPushTokensForOwner_(accessToken, projectId, owner) {
  var url = 'https://firestore.googleapis.com/v1/projects/' + projectId +
    '/databases/(default)/documents/fcm_tokens?pageSize=100';
  var res = UrlFetchApp.fetch(url, {
    headers: { Authorization: 'Bearer ' + accessToken },
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) return [];
  var json = JSON.parse(res.getContentText() || '{}');
  var out = [];
  var vistos = {};
  (json.documents || []).forEach(function (doc) {
    var fields = doc.fields || {};
    var token = fsString_(fields, 'token');
    var tokenOwner = fsString_(fields, 'owner');
    var enabled = !(fields.enabled && fields.enabled.booleanValue === false);
    if (token && tokenOwner === owner && enabled && !vistos[token]) {
      vistos[token] = true;
      out.push({ token: token, name: doc.name });
    }
  });
  return out;
}

// URL pública da foto da pessoa: pelo ID conhecido ou procurando o nome
// nos documentos de colaboradores, preferindo a busca mais específica
// (ex.: "Silvia Nascimento" antes de "Silvia"), como o app. Sem foto
// hospedada, ''.
function fotoPessoaUrl_(accessToken, projectId, pessoa) {
  if (!pessoa) return '';
  if (pessoa.id) {
    var porId = requesterPhotoUrl_(accessToken, projectId, {
      requestedById: { stringValue: pessoa.id },
    });
    if (porId) return porId;
  }
  var url = 'https://firestore.googleapis.com/v1/projects/' + projectId +
    '/databases/(default)/documents/colaboradores?pageSize=100';
  var res = UrlFetchApp.fetch(url, {
    headers: { Authorization: 'Bearer ' + accessToken },
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) return '';
  var json = JSON.parse(res.getContentText() || '{}');
  var docs = json.documents || [];
  for (var b = 0; b < pessoa.buscas.length; b++) {
    for (var i = 0; i < docs.length; i++) {
      var fields = docs[i].fields || {};
      var nome = normalizarTexto_(
        fsString_(fields, 'nomeCompleto') || fsString_(fields, 'nome'));
      if (nome.indexOf(pessoa.buscas[b]) === -1) continue;
      var foto = fsString_(fields, 'fotoPerfil').trim();
      if (/^https:\/\/[^\s]+$/.test(foto) && foto.length <= 500 &&
          !/\.(mp4|webm|mov)(\?|$)/i.test(foto)) {
        return foto;
      }
      return '';
    }
  }
  return '';
}

// ----------------------------------------------------------------------------
// Leitura da escala (Backup Atualizado)
// ----------------------------------------------------------------------------
// Data alvo em America/Sao_Paulo: diasAFrente 0 = hoje, 1 = amanhã.
function dataAlvo_(diasAFrente) {
  var base = new Date(Date.now() + diasAFrente * 24 * 60 * 60 * 1000);
  var partes = Utilities.formatDate(base, FOLGA_TZ_, 'yyyy-MM-dd').split('-');
  var ano = parseInt(partes[0], 10);
  var mes = parseInt(partes[1], 10); // 1-12
  var dia = parseInt(partes[2], 10);
  // Dia da semana da data alvo (0=domingo), calculado ao meio-dia UTC
  // para não escorregar de fuso.
  var semana = new Date(Date.UTC(ano, mes - 1, dia, 12)).getUTCDay();
  return {
    ano: ano, mes: mes, dia: dia, semana: semana,
    chave: partes.join('-'),
  };
}

var FOLGA_MESES_ = [
  'JANEIRO', 'FEVEREIRO', 'MARCO', 'ABRIL', 'MAIO', 'JUNHO',
  'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO',
];

function lerCodigosDoDia_(alvo) {
  var codigos = lerCodigosDosDias_([alvo])[alvo.chave];
  if (!codigos) {
    throw new Error('Coluna do dia ' + alvo.chave + ' não encontrada em ' + FOLGA_ABA_ + '.');
  }
  return codigos;
}

// Lê os códigos de uma ou mais datas numa passada só pela planilha.
// Retorna { 'yyyy-MM-dd': { whatyson, viviane, silvia, sabrinna } };
// data sem coluna na planilha fica de fora do resultado. Código vazio
// vira '-', como o app trata dia sem registro.
function lerCodigosDosDias_(alvos) {
  var sheet = SpreadsheetApp.openById(FOLGA_PLANILHA_ID_).getSheetByName(FOLGA_ABA_);
  if (!sheet) throw new Error('Aba "' + FOLGA_ABA_ + '" não encontrada na Projeto Escala.');
  var values = sheet.getDataRange().getValues();
  var linhas = linhasPessoas_(values);

  var resultado = {};
  alvos.forEach(function (alvo) {
    var coluna = encontrarColunaDoDia_(values, alvo);
    if (coluna === -1) return;
    var codigos = {};
    Object.keys(linhas).forEach(function (chave) {
      var linha = linhas[chave];
      var codigo = linha === -1 ? '' :
        String(values[linha][coluna] == null ? '' : values[linha][coluna])
          .trim().toUpperCase();
      codigos[chave] = codigo || '-';
    });
    resultado[alvo.chave] = codigos;
  });
  return resultado;
}

// Linha de cada pessoa na coluna B, com a mesma preferência do app:
// Silvia Nascimento antes de outra Silvia; Sabrinna antes de Sabrina.
function linhasPessoas_(values) {
  var melhores = {
    whatyson: { linha: -1, pontos: 0 },
    viviane: { linha: -1, pontos: 0 },
    silvia: { linha: -1, pontos: 0 },
    sabrinna: { linha: -1, pontos: 0 },
  };
  function considerar(chave, linha, pontos) {
    if (pontos > melhores[chave].pontos) {
      melhores[chave] = { linha: linha, pontos: pontos };
    }
  }
  for (var r = 0; r < values.length; r++) {
    var nome = normalizarTexto_(values[r][1]); // nomes na coluna B
    if (!nome) continue;
    if (nome.indexOf('WHATYSON') !== -1) considerar('whatyson', r, 1);
    if (nome.indexOf('VIVIANE') !== -1) considerar('viviane', r, 1);
    if (nome.indexOf('SILVIA') !== -1 && nome.indexOf('NASCIMENTO') !== -1) {
      considerar('silvia', r, 2);
    } else if (nome.indexOf('SILVIA') !== -1) {
      considerar('silvia', r, 1);
    }
    if (nome.indexOf('SABRINNA') !== -1) {
      considerar('sabrinna', r, 2);
    } else if (nome.indexOf('SABRINA') !== -1) {
      considerar('sabrinna', r, 1);
    }
  }
  var linhas = {};
  Object.keys(melhores).forEach(function (chave) {
    linhas[chave] = melhores[chave].linha;
  });
  return linhas;
}

// Acha a coluna da data alvo: linha de dias (1, 2, 3...), mês nas linhas
// acima e, para desempatar meses repetidos, o dia da semana.
function encontrarColunaDoDia_(values, alvo) {
  var limite = Math.min(values.length, 30);
  var linhaDias = -1;
  var primeiraColuna = -1;
  for (var r = 0; r < limite && linhaDias === -1; r++) {
    for (var c = 0; c + 2 < values[r].length; c++) {
      if (numeroDia_(values[r][c]) === 1 &&
          numeroDia_(values[r][c + 1]) === 2 &&
          numeroDia_(values[r][c + 2]) === 3) {
        linhaDias = r;
        primeiraColuna = c;
        break;
      }
    }
  }
  if (linhaDias === -1) return -1;

  var mesAlvo = FOLGA_MESES_[alvo.mes - 1];
  var candidatos = [];
  var mesAtual = '';
  var diaAnterior = 0;
  var maxColunas = values[linhaDias].length;
  for (var col = 0; col < maxColunas; col++) {
    var mesDetectado = '';
    for (var acima = 0; acima <= linhaDias; acima++) {
      mesDetectado = nomeMes_(values[acima][col]) || mesDetectado;
    }
    var dia = numeroDia_(values[linhaDias][col]);
    if (mesDetectado) {
      mesAtual = mesDetectado;
    } else if (col >= primeiraColuna && dia === 1 && diaAnterior >= 28 && mesAtual) {
      mesAtual = FOLGA_MESES_[(FOLGA_MESES_.indexOf(mesAtual) + 1) % 12];
    }
    if (col >= primeiraColuna && dia !== null) {
      if (dia === alvo.dia && mesAtual === mesAlvo) candidatos.push(col);
      diaAnterior = dia;
    }
  }
  if (!candidatos.length) return -1;
  if (candidatos.length === 1) return candidatos[0];

  // Mesmo mês/dia em anos diferentes: desempata pelo dia da semana
  // escrito nas linhas acima da linha de dias.
  for (var i = 0; i < candidatos.length; i++) {
    for (var linha = 0; linha < linhaDias; linha++) {
      if (diaSemana_(values[linha][candidatos[i]]) === alvo.semana) {
        return candidatos[i];
      }
    }
  }
  return candidatos[candidatos.length - 1];
}

function numeroDia_(valor) {
  if (valor instanceof Date) return valor.getDate();
  var texto = String(valor == null ? '' : valor).trim();
  if (/^\d{1,2}$/.test(texto)) {
    var n = parseInt(texto, 10);
    return (n >= 1 && n <= 31) ? n : null;
  }
  var br = texto.match(/^(\d{1,2})[\/\-](\d{1,2})(?:[\/\-]\d{2,4})?$/);
  if (br) return parseInt(br[1], 10);
  return null;
}

function nomeMes_(valor) {
  var texto = normalizarTexto_(valor);
  if (!texto) return '';
  for (var i = 0; i < FOLGA_MESES_.length; i++) {
    if (texto === FOLGA_MESES_[i] ||
        texto.indexOf(FOLGA_MESES_[i] + ' ') === 0 ||
        texto.indexOf(' ' + FOLGA_MESES_[i]) !== -1) {
      return FOLGA_MESES_[i];
    }
  }
  return '';
}

function diaSemana_(valor) {
  var texto = normalizarTexto_(valor);
  if (!texto) return -1;
  var nomes = ['DOMINGO', 'SEGUNDA', 'TERCA', 'QUARTA', 'QUINTA', 'SEXTA', 'SABADO'];
  var curtos = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'];
  for (var i = 0; i < 7; i++) {
    if (texto.indexOf(nomes[i]) === 0 || texto === curtos[i] ||
        texto.indexOf(curtos[i] + ' ') === 0 || texto.indexOf(curtos[i] + '-') === 0) {
      return i;
    }
  }
  return -1;
}

function normalizarTexto_(valor) {
  return String(valor == null ? '' : valor)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toUpperCase().replace(/\s+/g, ' ').trim();
}

// ----------------------------------------------------------------------------
// Cards da tela Equipe — mesmas lógicas do app (t3.html/index.html)
// ----------------------------------------------------------------------------
// codigosAlvo: códigos do dia alvo (amanhã na véspera, hoje de manhã).
// codigosAnterior: códigos do dia anterior ao alvo, só para o card da
// Silvia (fechamento/intermediário no dia anterior, abertura no alvo).
// periodo: 'vespera' ou 'dia', só para o texto do card da Silvia.
// Retorna os cards verdadeiros, na ordem em que aparecem no app.
function avaliarCards_(codigosAlvo, codigosAnterior, periodo) {
  var w = codigoCard_(codigosAlvo.whatyson);
  var viviane = codigoCard_(codigosAlvo.viviane);
  var silvia = codigoCard_(codigosAlvo.silvia);
  var sabrinna = codigoCard_(codigosAlvo.sabrinna);

  var fechamento = ['F', 'PF'];
  var folga = ['FG', 'FF'];
  var cards = [];

  // 1. Whatyson & Sabrinna • Fechamentos Juntos (os dois em F ou PF)
  if (fechamento.indexOf(w) !== -1 && fechamento.indexOf(sabrinna) !== -1) {
    cards.push({
      chave: 'whatyson-sabrinna-fechamentos',
      envolvidos: ['whatyson', 'sabrinna'],
      fotoPorDestinatario: { whatyson: 'sabrinna', sabrinna: 'whatyson' },
      texto: 'Whatyson & Sabrinna • Fechamentos Juntos (' + w + ' + ' + sabrinna + ').',
      textos: {
        whatyson: 'Whatyson & Sabrinna • Fechamentos Juntos (' + w + ' + ' + sabrinna + ').',
        sabrinna: 'você e o Whatyson estão no fechamento juntos (' + sabrinna + ' + ' + w + ').',
      },
    });
  }

  // 2. Silvia Nascimento • Fech./Interm. → Abertura
  //    Silvia em F, PF ou I no dia anterior e em A, A1, A2 ou PA no alvo.
  if (codigosAnterior) {
    var silviaAnterior = codigoCard_(codigosAnterior.silvia);
    var tarde = ['F', 'PF', 'I'];
    var abertura = ['A', 'A1', 'A2', 'PA'];
    if (tarde.indexOf(silviaAnterior) !== -1 && abertura.indexOf(silvia) !== -1) {
      var turnoAnterior = silviaAnterior === 'I' ? 'intermediário' : 'fechamento';
      cards.push({
        chave: 'silvia-fech-interm-abertura',
        envolvidos: ['whatyson', 'silvia'],
        fotoPorDestinatario: { whatyson: 'silvia', silvia: 'whatyson' },
        texto: periodo === 'vespera'
          ? 'Silvia Nascimento • Fech./Interm. → Abertura: Silvia faz ' +
            turnoAnterior + ' hoje (' + silviaAnterior + ') e abre amanhã (' + silvia + ').'
          : 'Silvia Nascimento • Fech./Interm. → Abertura: Silvia fez ' +
            turnoAnterior + ' ontem (' + silviaAnterior + ') e abre hoje (' + silvia + ').',
        textos: {
          whatyson: periodo === 'vespera'
            ? 'Silvia Nascimento • Fech./Interm. → Abertura: Silvia faz ' +
              turnoAnterior + ' hoje (' + silviaAnterior + ') e abre amanhã (' + silvia + ').'
            : 'Silvia Nascimento • Fech./Interm. → Abertura: Silvia fez ' +
              turnoAnterior + ' ontem (' + silviaAnterior + ') e abre hoje (' + silvia + ').',
          silvia: periodo === 'vespera'
            ? 'você abre depois de fazer ' + turnoAnterior + ' hoje (' +
              silviaAnterior + ' → ' + silvia + ').'
            : 'você abre depois de ter feito ' + turnoAnterior + ' ontem (' +
              silviaAnterior + ' → ' + silvia + ').',
        },
      });
    }
  }

  // 3. Whatyson & Silvia • Folgas Juntos (os dois em FG ou FF)
  if (folga.indexOf(w) !== -1 && folga.indexOf(silvia) !== -1) {
    cards.push({
      chave: 'whatyson-silvia-folgas',
      envolvidos: ['whatyson', 'silvia'],
      fotoPorDestinatario: { whatyson: 'silvia', silvia: 'whatyson' },
      texto: 'Whatyson & Silvia • Folgas Juntos (' + w + ' + ' + silvia + ').',
      textos: {
        whatyson: 'Whatyson & Silvia • Folgas Juntos (' + w + ' + ' + silvia + ').',
        silvia: 'você e o Whatyson estão de folga juntos (' + silvia + ' + ' + w + ').',
      },
    });
  }

  // 4. Whatyson & Viviane • Folgas Juntos (os dois em FG ou FF)
  if (folga.indexOf(w) !== -1 && folga.indexOf(viviane) !== -1) {
    cards.push({
      chave: 'whatyson-viviane-folgas',
      envolvidos: ['whatyson', 'viviane'],
      fotoPorDestinatario: { whatyson: 'viviane', viviane: 'whatyson' },
      texto: 'Whatyson & Viviane • Folgas Juntos (' + w + ' + ' + viviane + ').',
      textos: {
        whatyson: 'Whatyson & Viviane • Folgas Juntos (' + w + ' + ' + viviane + ').',
        viviane: 'você e o Whatyson estão de folga juntos (' + viviane + ' + ' + w + ').',
      },
    });
  }

  // 5. Whatyson & Viviane • Turnos Juntos: mesmo código de trabalho
  //    (FG, FF, FR, AT, VG e '-' não contam) ou os dois no fechamento
  //    F/PF (inclui PF + Fechamento), igual ao app.
  var naoTrabalho = ['FG', 'FF', 'FR', 'AT', 'VG', '-'];
  var mesmoCodigo = naoTrabalho.indexOf(w) === -1 &&
    naoTrabalho.indexOf(viviane) === -1 && w === viviane;
  var parFechamento = fechamento.indexOf(w) !== -1 &&
    fechamento.indexOf(viviane) !== -1;
  if (mesmoCodigo || parFechamento) {
    cards.push({
      chave: 'whatyson-viviane-turnos',
      envolvidos: ['whatyson', 'viviane'],
      fotoPorDestinatario: { whatyson: 'viviane', viviane: 'whatyson' },
      texto: 'Whatyson & Viviane • Turnos Juntos: ' +
        (parFechamento ? 'fechamento' : rotuloTurno_(w)) +
        ' (' + w + ' + ' + viviane + ').',
      textos: {
        whatyson: 'Whatyson & Viviane • Turnos Juntos: ' +
          (parFechamento ? 'fechamento' : rotuloTurno_(w)) +
          ' (' + w + ' + ' + viviane + ').',
        viviane: 'você e o Whatyson estão no mesmo turno: ' +
          (parFechamento ? 'fechamento' : rotuloTurno_(viviane)) +
          ' (' + viviane + ' + ' + w + ').',
      },
    });
  }

  // 6. Whatyson, Silvia & Sabrinna • Folgas Juntos (os três em FG ou FF)
  if (folga.indexOf(w) !== -1 && folga.indexOf(silvia) !== -1 &&
      folga.indexOf(sabrinna) !== -1) {
    cards.push({
      chave: 'whatyson-silvia-sabrinna-folgas',
      envolvidos: ['whatyson', 'silvia', 'sabrinna'],
      fotoPorDestinatario: {
        whatyson: 'silvia', silvia: 'whatyson', sabrinna: 'whatyson',
      },
      texto: 'Whatyson, Silvia & Sabrinna • Folgas Juntos (' +
        w + ' + ' + silvia + ' + ' + sabrinna + ').',
      textos: {
        whatyson: 'Whatyson, Silvia & Sabrinna • Folgas Juntos (' +
          w + ' + ' + silvia + ' + ' + sabrinna + ').',
        silvia: 'você, o Whatyson e a Sabrinna estão de folga juntos (' +
          silvia + ' + ' + w + ' + ' + sabrinna + ').',
        sabrinna: 'você, o Whatyson e a Silvia estão de folga juntos (' +
          sabrinna + ' + ' + w + ' + ' + silvia + ').',
      },
    });
  }

  return cards;
}

function codigoCard_(codigo) {
  var c = String(codigo == null ? '' : codigo).trim().toUpperCase();
  return c || '-';
}

function rotuloTurno_(codigo) {
  var rotulos = {
    'A': 'abertura',
    'A1': 'abertura 1',
    'A2': 'abertura 2',
    'PA': 'permanente de abertura',
    'I': 'intermediário',
    'F': 'fechamento',
    'PF': 'permanente de fechamento',
  };
  return rotulos[codigo] || codigo;
}

// ----------------------------------------------------------------------------
// Testes manuais (rodar no editor)
// ----------------------------------------------------------------------------
// Push de teste, marcado como teste, só para os aparelhos do Whatyson,
// com a foto da Viviane. Não manda teste para elas.
function testarPushFolgaTurno() {
  var sent = enviarPushFolgaTurno_({
    title: 'Escala Decathlon',
    body: 'Teste: Whatyson & Viviane • Folgas Juntos. Aviso dos cards funcionando neste aparelho.',
    tag: 'folga-turno-teste',
    tipo: 'folga-turno',
    destinatario: 'whatyson',
    url: FOLGA_APP_URL_,
    badge: PUSH_BADGE_URL_,
    icon: PUSH_ICON_URL_,
  }, pessoaFolga_('viviane'), 'whatyson');
  Logger.log('Push de teste enviado para %s aparelho(s) do Whatyson.', sent);
  return sent;
}

// Só lê e mostra no log, sem enviar push: os cards que sairiam na
// manhã de hoje e na véspera de amanhã.
function conferirFolgaTurnoAgora() {
  [
    { periodo: 'dia', diasAFrente: 0, rotulo: 'Hoje (manhã)' },
    { periodo: 'vespera', diasAFrente: 1, rotulo: 'Amanhã (véspera)' },
  ].forEach(function (item) {
    var alvo = dataAlvo_(item.diasAFrente);
    var anterior = dataAlvo_(item.diasAFrente - 1);
    var leituras = lerCodigosDosDias_([anterior, alvo]);
    var codigos = leituras[alvo.chave];
    if (!codigos) {
      Logger.log('%s (%s): coluna do dia não encontrada na planilha.',
        item.rotulo, alvo.chave);
      return;
    }
    var cards = avaliarCards_(codigos, leituras[anterior.chave] || null, item.periodo);
    Logger.log('%s (%s): Whatyson=%s Viviane=%s Silvia=%s Sabrinna=%s -> %s',
      item.rotulo, alvo.chave,
      codigos.whatyson, codigos.viviane, codigos.silvia, codigos.sabrinna,
      cards.length
        ? montarAvisosFolgaTurno_(cards, item.periodo).map(function (aviso) {
            return '[' + aviso.pessoa + '] ' + aviso.body;
          }).join(' | ')
        : 'nenhum card, sem push');
  });
}
