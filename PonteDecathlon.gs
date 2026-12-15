// Ponte Decathlon — cole este código no projeto em script.google.com
// Depois: Implantar > Gerenciar implantações > editar > Nova versão
// (a URL /exec continua a mesma).
// Busca o produto e confere o estoque de verdade para o CEP,
// usando a simulação de entrega da Decathlon: só retorna tamanhos
// com entrega ou retirada para o CEP informado (padrão 74230-010).

function doGet(e) {
  var q = String((e && e.parameter && e.parameter.q) || '').trim();
  var cep = String((e && e.parameter && e.parameter.cep) || '').replace(/\D/g, '');
  if (cep.length !== 8) cep = '74230010';
  var out = { ok: false, cep: cep, produtos: [] };
  if (!q) return json_(out);

  var base = 'https://secure.decathlon.com.br/api/catalog_system/pub/products/search?';
  var urls = [];
  if (/^\d+$/.test(q)) {
    if (q.length >= 12) urls.push(base + 'fq=alternateIds_Ean:' + encodeURIComponent(q));
    urls.push(base + 'fq=alternateIds_RefId:' + encodeURIComponent(q));
    if (q.length < 12) urls.push(base + 'fq=alternateIds_Ean:' + encodeURIComponent(q));
  }
  urls.push(base + 'ft=' + encodeURIComponent(q) + '&_from=0&_to=9');

  var catalogo = null;
  for (var i = 0; i < urls.length; i++) {
    try {
      var resp = UrlFetchApp.fetch(urls[i], {
        muteHttpExceptions: true,
        headers: { 'User-Agent': 'Mozilla/5.0' }
      });
      if (resp.getResponseCode() !== 200) continue;
      var data = JSON.parse(resp.getContentText());
      if (data && data.length) { catalogo = data.slice(0, 10); break; }
    } catch (err) {}
  }
  if (!catalogo) return json_(out);

  var estoque = simularEstoque_(catalogo, cep);
  if (!estoque) {
    out.erro = 'estoque';
    return json_(out);
  }

  out.ok = true;
  out.produtos = catalogo
    .map(function (p) { return montarProduto_(p, estoque); })
    .filter(function (p) { return p.tamanhos.length; });
  return json_(out);
}

function simularEstoque_(produtos, cep) {
  var itens = [];
  produtos.forEach(function (p) {
    (p.items || []).forEach(function (item) {
      var seller = (item.sellers || [])[0] || {};
      if (item.itemId && itens.length < 100) {
        itens.push({ id: String(item.itemId), quantity: 1, seller: String(seller.sellerId || '1') });
      }
    });
  });
  if (!itens.length) return {};

  for (var tentativa = 0; tentativa < 2; tentativa++) {
    try {
      var resp = UrlFetchApp.fetch(
        'https://secure.decathlon.com.br/api/checkout/pub/orderForms/simulation?sc=1',
        {
          method: 'post',
          contentType: 'application/json',
          muteHttpExceptions: true,
          headers: { 'User-Agent': 'Mozilla/5.0' },
          payload: JSON.stringify({ items: itens, postalCode: cep, country: 'BRA' })
        }
      );
      if (resp.getResponseCode() !== 200) continue;
      var data = JSON.parse(resp.getContentText());
      var mapa = {};
      (data.items || []).forEach(function (item, idx) {
        var log = (data.logisticsInfo || []).filter(function (l) {
          return Number(l.itemIndex) === idx;
        })[0] || {};
        var entrega = '';
        var retirada = [];
        (log.slas || []).forEach(function (sla) {
          if (sla.deliveryChannel === 'pickup-in-point') {
            var loja = sla.pickupStoreInfo && sla.pickupStoreInfo.friendlyName;
            if (loja && retirada.indexOf(loja) === -1) retirada.push(loja);
          } else if (!entrega && sla.shippingEstimate) {
            entrega = String(sla.shippingEstimate);
          }
        });
        mapa[String(item.id)] = {
          disponivel: item.availability === 'available' && (!!entrega || retirada.length > 0),
          entrega: entrega,
          retirada: retirada
        };
      });
      return mapa;
    } catch (err) {}
  }
  return null;
}

function montarProduto_(p, estoque) {
  var tamanhos = [];
  var melhor = null;
  var entrega = '';
  var retirada = [];

  (p.items || []).forEach(function (item) {
    var sim = estoque[String(item.itemId)];
    if (!sim || !sim.disponivel) return;

    var nomeItem = String(item.name || '');
    var tamanho = (item.Tamanho && item.Tamanho[0]) ||
      (nomeItem.indexOf(' - ') > -1 ? nomeItem.split(' - ').pop().trim() : nomeItem);
    tamanhos.push({ tamanho: String(tamanho) });
    if (!entrega && sim.entrega) entrega = sim.entrega;
    sim.retirada.forEach(function (loja) {
      if (retirada.indexOf(loja) === -1) retirada.push(loja);
    });

    (item.sellers || []).forEach(function (seller) {
      var oferta = seller.commertialOffer || {};
      var preco = Number(oferta.Price || 0);
      if (!(preco > 0)) return;
      var pix = 0;
      (oferta.Installments || []).forEach(function (parcela) {
        var valor = Number(parcela.Value || 0);
        if (/pix/i.test(parcela.PaymentSystemName || '') &&
            Number(parcela.NumberOfInstallments || 1) === 1 && valor > 0 &&
            (!pix || valor < pix)) {
          pix = valor;
        }
      });
      if (!melhor || preco < melhor.preco) {
        melhor = { item: item, preco: preco, pix: pix };
      }
    });
  });

  var item = (melhor && melhor.item) ||
    (p.items || []).filter(function (i) { return (i.images || []).length; })[0] ||
    (p.items || [])[0] || {};
  var descricao = String(p.metaTagDescription || p.description || '')
    .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (descricao.length > 500) descricao = descricao.slice(0, 497).trim() + '…';

  return {
    tamanhos: tamanhos,
    entrega: entrega,
    retirada: retirada,
    codigo: String(p.productReference || ''),
    nome: p.productName || '',
    descricao: descricao,
    valor: melhor ? melhor.preco : null,
    valorPix: (melhor && melhor.pix && melhor.pix !== melhor.preco) ? melhor.pix : null,
    disponivel: tamanhos.length > 0,
    imagem: (item.images && item.images[0] && item.images[0].imageUrl) || '',
    url: 'https://www.decathlon.com.br/' + (p.linkText || '') + '/p'
  };
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
