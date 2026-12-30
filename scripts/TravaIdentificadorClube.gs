/**
 * ============================================================================
 * TRAVA DO IDENTIFICADOR ÚNICO DO CLUBE (RegisClubePlus)
 * ============================================================================
 * Regra do Whatyson (17/12/2026): o mesmo identificador de Clube não pode
 * ser cadastrado mais de uma vez. O registros.html já bloqueia na tela;
 * esta é a trava de verdade no servidor, que também cobre dois salvamentos
 * ao mesmo tempo (o doPost do Código.gs já roda com LockService, então um
 * salvamento espera o outro terminar antes de conferir a planilha).
 *
 * COMO INSTALAR (uma vez só):
 * 1. No projeto Apps Script RegisClubePlus, crie um arquivo novo chamado
 *    TravaIdentificadorClube.gs e cole todo este conteúdo.
 * 2. No Código.gs, dentro da função salvarNovoRegistro_, logo depois da
 *    linha "const batchItems = isBatch ? body.batchItems : [];" e antes do
 *    upload da foto, adicione esta linha:
 *
 *      validarIdentificadorClubeUnico_(ss, category, identifier, batchItems);
 *
 * 3. Implante uma nova versão da Web App (a URL continua a mesma).
 *
 * A comparação ignora espaços, pontos, hífen e barra, igual ao
 * registros.html. Identificador vazio não é duplicidade. Plus não muda.
 * ============================================================================
 */

function normalizarIdentificadorClube_(identifier) {
  return String(identifier === null || identifier === undefined ? '' : identifier)
    .trim()
    .replace(/[\s.\-\/]/g, '')
    .toUpperCase();
}

function validarIdentificadorClubeUnico_(ss, category, identifier, batchItems) {
  if (category !== 'clube') return;

  var rawValues = [identifier];
  (Array.isArray(batchItems) ? batchItems : []).forEach(function (item) {
    if (item) {
      rawValues.push(
        item.identifier !== undefined && item.identifier !== null
          ? item.identifier
          : item.identificacao
      );
    }
  });

  var wanted = {};
  var hasIdentifier = false;
  rawValues.forEach(function (value) {
    var normalized = normalizarIdentificadorClube_(value);
    if (!normalized) return;
    if (wanted[normalized]) {
      throw new Error(
        'O identificador ' + String(value).trim() +
        ' aparece mais de uma vez neste lançamento. Confira e deixe só um cadastro dele.'
      );
    }
    wanted[normalized] = true;
    hasIdentifier = true;
  });
  if (!hasIdentifier) return;

  var sheet = ss.getSheetByName(ABA_CLUBE_NOME);
  if (!sheet || sheet.getLastRow() < 2) return;

  var map = mapearColunasAba_(sheet);
  if (map.identificador === -1) return;

  var lastRow = sheet.getLastRow();
  var lastCol = Math.max(1, sheet.getLastColumn());
  var values = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  var displays = sheet.getRange(2, 1, lastRow - 1, lastCol).getDisplayValues();

  for (var r = 0; r < values.length; r++) {
    var existing = normalizarIdentificadorClube_(values[r][map.identificador]);
    if (!existing || !wanted[existing]) continue;

    var who = map.colaborador >= 0 ? String(displays[r][map.colaborador] || '').trim() : '';
    var when = map.dia >= 0 ? String(displays[r][map.dia] || '').trim() : '';
    var details = [who ? 'por ' + who : '', when ? 'em ' + when : '']
      .filter(function (part) { return part; })
      .join(' ');
    throw new Error(
      'Este identificador já foi cadastrado' + (details ? ' ' + details : '') +
      '. Confira o número antes de salvar de novo.'
    );
  }
}
