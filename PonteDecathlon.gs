// Ponte Decathlon — cole este código em um projeto novo no script.google.com
// Depois: Implantar > Nova implantação > App da Web
// Executar como: Eu | Quem tem acesso: Qualquer pessoa
// Copie a URL gerada (termina com /exec).
// Você pode colar essa URL direto no produtos.html (Configurar ponte)
// ou enviar para o Sol embutir na página para a equipe toda.

function doGet(e) {
  var q = String((e && e.parameter && e.parameter.q) || '').trim();
  var out = { ok: false, produtos: [] };
  if (!q) return json_(out);

  var base = 'https://secure.decathlon.com.br/api/catalog_system/pub/products/search?';
  var urls = [];
  if (/^\d+$/.test(q)) {
    if (q.length >= 12) urls.push(base + 'fq=alternateIds_Ean:' + encodeURIComponent(q));
    urls.push(base + 'fq=alternateIds_RefId:' + encodeURIComponent(q));
    if (q.length < 12) urls.push(base + 'fq=alternateIds_Ean:' + encodeURIComponent(q));
  }
  urls.push(base + 'ft=' + encodeURIComponent(q) + '&_from=0&_to=9');

  for (var i = 0; i < urls.length; i++) {
    try {
      var resp = UrlFetchApp.fetch(urls[i], {
        muteHttpExceptions: true,
        headers: { 'User-Agent': 'Mozilla/5.0' }
      });
      if (resp.getResponseCode() !== 200) continue;
      var data = JSON.parse(resp.getContentText());
      if (data && data.length) {
        out.ok = true;
        out.produtos = data.slice(0, 10).map(montarProduto_).filter(function (p) { return p.disponivel && p.tamanhos.length; });
        break;
      }
    } catch (err) {}
  }
  return json_(out);
}

function montarProduto_(p) {
  var melhor = null;
  (p.items || []).forEach(function (item) {
    (item.sellers || []).forEach(function (seller) {
      var oferta = seller.commertialOffer || {};
      var preco = Number(oferta.Price || 0);
      if (!(preco > 0)) return;
      var disponivel = Number(oferta.AvailableQuantity || 0) > 0;
      var pix = 0;
      (oferta.Installments || []).forEach(function (parcela) {
        var valor = Number(parcela.Value || 0);
        if (/pix/i.test(parcela.PaymentSystemName || '') &&
            Number(parcela.NumberOfInstallments || 1) === 1 && valor > 0 &&
            (!pix || valor < pix)) {
          pix = valor;
        }
      });
      var candidato = { item: item, preco: preco, pix: pix, disponivel: disponivel };
      if (!melhor ||
          (candidato.disponivel && !melhor.disponivel) ||
          (candidato.disponivel === melhor.disponivel && candidato.preco < melhor.preco)) {
        melhor = candidato;
      }
    });
  });

  var item = (melhor && melhor.item) ||
    (p.items || []).filter(function (i) { return (i.images || []).length; })[0] ||
    (p.items || [])[0] || {};
  var descricao = String(p.metaTagDescription || p.description || '')
    .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (descricao.length > 500) descricao = descricao.slice(0, 497).trim() + '…';

  var tamanhos = [];
  (p.items || []).forEach(function (item) {
    var qtd = 0;
    (item.sellers || []).forEach(function (seller) {
      qtd += Number((seller.commertialOffer || {}).AvailableQuantity || 0);
    });
    if (qtd > 0) {
      var nomeItem = String(item.name || '');
      var tamanho = nomeItem.indexOf(' - ') > -1 ? nomeItem.split(' - ').pop().trim() : nomeItem;
      tamanhos.push({ tamanho: tamanho, estoque: qtd });
    }
  });

  return {
    tamanhos: tamanhos,
    codigo: String(p.productReference || ''),
    nome: p.productName || '',
    descricao: descricao,
    valor: melhor ? melhor.preco : null,
    valorPix: (melhor && melhor.pix && melhor.pix !== melhor.preco) ? melhor.pix : null,
    disponivel: melhor ? melhor.disponivel : false,
    imagem: (item.images && item.images[0] && item.images[0].imageUrl) || '',
    url: 'https://www.decathlon.com.br/' + (p.linkText || '') + '/p'
  };
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
