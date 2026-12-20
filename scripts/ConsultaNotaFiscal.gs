/**
 * ConsultaNotaFiscal.gs
 * Ponte pra buscar a página da nota fiscal (NFC-e) no servidor, sem o
 * bloqueio de CORS do navegador. O app da despensa manda o endereço
 * completo do QR Code (com o código de validação) e recebe o HTML da
 * página da SEFAZ pra extrair os itens.
 *
 * Como usar:
 * 1. Cole este arquivo num projeto do Apps Script (pode ser um novo).
 * 2. Implantar > Nova implantação > App da Web.
 * 3. Executar como: você. Acesso: qualquer pessoa.
 * 4. Copie a URL implantada e mande pro Remy colar no app da despensa.
 */

function doPost(e) {
  var body = {};
  try { body = JSON.parse(e.postData.contents || '{}'); } catch (err) {}
  if (body.action === 'consultarNota') return consultarNota_(body);
  return json_({ ok: false, error: 'acao-desconhecida' });
}

function doGet() {
  return json_({ ok: true, servico: 'ConsultaNotaFiscal' });
}

function consultarNota_(body) {
  var url = String(body.url || '').trim();
  var chave = String(body.chave || '').replace(/\D/g, '');
  if (!/^https?:\/\//i.test(url)) {
    if (chave.length !== 44) return json_({ ok: false, error: 'sem-url-nem-chave' });
    url = 'https://nfeweb.sefaz.go.gov.br/nfeweb/sites/nfce/danfeNFCe?p=' + encodeURIComponent(chave + '|2|1');
  }
  // Só busca em site de SEFAZ (gov.br), nada de endereço qualquer.
  var host = url.replace(/^https?:\/\//i, '').split('/')[0].toLowerCase();
  if (!/\.gov\.br$/.test(host)) return json_({ ok: false, error: 'host-nao-permitido', host: host });

  url = url.replace(/\|/g, '%7C');
  var resp = UrlFetchApp.fetch(url, {
    method: 'get',
    followRedirects: true,
    muteHttpExceptions: true,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml'
    }
  });
  var html = resp.getContentText('UTF-8');
  return json_({
    ok: resp.getResponseCode() >= 200 && resp.getResponseCode() < 400,
    status: resp.getResponseCode(),
    html: html
  });
}

function json_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
