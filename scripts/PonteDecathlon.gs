// Ponte Decathlon — cole este código no projeto em script.google.com
// Depois: Implantar > Gerenciar implantações > editar > Nova versão
// (a URL /exec continua a mesma).
// Busca o produto e confere o estoque de verdade para o CEP,
// usando a simulação de entrega da Decathlon: só retorna tamanhos
// com entrega ou retirada para o CEP informado (padrão 74230-010).
//
// Produtos salvos (aba "Produtos Salvos" da planilha Projeto Escala):
//   ?acao=listar
//   ?acao=salvar&quemSalvou=Nome&secao=Montanha&codigo=123&produto=...&valor=..&valorPix=..&imagem=..&link=..
//   ?acao=remover&codigo=123&secao=Montanha&quemSalvou=Nome

var PLANILHA_ID_ = '1iIKhxwRci_G48hLU4idDUJVp7_0ecPD9KjmUe7eqKpw'; // Projeto Escala
var ABA_SALVOS_ = 'Produtos Salvos';
var CABECALHO_SALVOS_ = ['Data/Hora', 'Quem salvou', 'Seção', 'Código', 'Produto', 'Valor', 'Valor Pix', 'Imagem', 'Link', 'Esporte', 'Grupo de Esporte'];

function doGet(e) {
  var params = (e && e.parameter) || {};
  var acao = String(params.acao || '').trim().toLowerCase();
  if (acao === 'listar') return listarSalvos_();
  if (acao === 'salvar') return salvarProduto_(params);
  if (acao === 'remover') return removerProduto_(params);

  var q = String(params.q || '').trim();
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
  out.produtos = catalogo.map(function (p) { return montarProduto_(p, estoque); });
  // Outras cores do mesmo modelo (produtos irmaos no catalogo).
  if (catalogo.length) {
    try { out.produtos[0].cores = buscarCores_(catalogo[0], cep); } catch (err) {}
  }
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
    var disponivelItem = !!(sim && sim.disponivel);
    if (!disponivelItem) {
      // Sem estoque pra pedido: ainda assim guarda o preco pra pagina mostrar.
      (item.sellers || []).forEach(function (seller) {
        var oferta = seller.commertialOffer || {};
        var preco = Number(oferta.Price || 0);
        if (preco > 0 && (!melhor || preco < melhor.preco)) {
          melhor = { item: item, preco: preco, pix: 0 };
        }
      });
      return;
    }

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
  // Todas as imagens do item escolhido (os outros itens são os tamanhos,
  // com as mesmas fotos repetidas em IDs diferentes).
  var imagens = [];
  (item.images || []).forEach(function (im) {
    var url = String((im && im.imageUrl) || '').trim();
    if (url && imagens.indexOf(url) === -1) imagens.push(url);
  });
  var descricao = String(p.metaTagDescription || p.description || '')
    .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (descricao.length > 500) descricao = descricao.slice(0, 497).trim() + '…';

  var esporteInfo = esporteProduto_(p);
  return {
    esporte: esporteInfo.esporte,
    grupoEsporte: esporteInfo.grupoEsporte,
    categorias: esporteInfo.categorias,
    tamanhos: tamanhos,
    entrega: entrega,
    retirada: retirada,
    codigo: String(p.productReference || ''),
    nome: p.productName || '',
    descricao: descricao,
    caracteristicas: caracteristicas_(p),
    valor: melhor ? melhor.preco : null,
    valorPix: (melhor && melhor.pix && melhor.pix !== melhor.preco) ? melhor.pix : null,
    disponivel: tamanhos.length > 0,
    semEstoque: tamanhos.length === 0,
    exclusivoSiteApp: exclusivoSiteApp_(p),
    marketplace: marketplace_(p),
    cor: corDoProduto_(p),
    cores: [],
    imagem: imagens[0] || '',
    imagens: imagens,
    url: 'https://www.decathlon.com.br/' + (p.linkText || '') + '/p'
  };
}


// TAG "Exclusivo Site/App": vem nos clusters do VTEX
// (ex.: "Exclusivo Site/App & Lojas Especialistas").
function exclusivoSiteApp_(p) {
  var textos = [];
  [p.productClusters, p.searchableClusters, p.clusterHighlights].forEach(function (obj) {
    Object.keys(obj || {}).forEach(function (k) { textos.push(String(obj[k] || '')); });
  });
  return textos.some(function (t) { return /exclusivo\s+site/i.test(t); });
}

// Marketplace: vendedor diferente da loja principal (sellerId "1").
function marketplace_(p) {
  return (p.items || []).some(function (item) {
    return (item.sellers || []).some(function (seller) {
      return String(seller.sellerId || '1') !== '1';
    });
  });
}

function corDoProduto_(p) {
  var item = (p.items || [])[0] || {};
  if (item.Cor && item.Cor[0]) return String(item.Cor[0]);
  return '';
}

var CORES_NOME_ = ['preta','preto','branca','branco','vermelha','vermelho','laranja','azul','verde','amarela','amarelo','rosa','roxa','roxo','violeta','bordo','bordô','bege','cinza','marrom','caqui','turquesa','dourada','dourado','prata','coral','lilas','lilás','menta','oliva','grafite','areia','creme','vinho','salmao','salmão','mostarda','petroleo','petróleo','marinho','clara','claro','escura','escuro'];

// Nome base do modelo, sem a cor do fim e sem a marca:
// "Mochila de Trilha 10L NH100 Quechua Preta" -> "Mochila de Trilha 10L NH100"
function nomeBaseModelo_(p) {
  var nome = String(p.productName || '').trim();
  var marca = String(p.brand || '').trim();
  var partes = nome.split(/\s+/);
  var mudou = true;
  while (mudou && partes.length > 2) {
    mudou = false;
    var ultima = normalizarTexto_(partes[partes.length - 1]);
    if (CORES_NOME_.indexOf(ultima) > -1) { partes.pop(); mudou = true; continue; }
    if (marca && normalizarTexto_(partes[partes.length - 1]) === normalizarTexto_(marca)) { partes.pop(); mudou = true; }
  }
  return partes.join(' ');
}

// Outras cores: busca pelo nome base e fica so com irmaos do mesmo modelo
// (mesma marca, nome comecando pelo nome base), com estoque conferido.
// Cor pelo fim do nome ("... Quechua Verde Caqui" -> "Verde Caqui"),
// porque o campo Cor do item as vezes vem estranho ("VERDE-VERDE").
function corDoNome_(p) {
  var nome = String(p.productName || '').trim();
  var base = nomeBaseModelo_(p);
  var resto = nome;
  if (normalizarTexto_(nome).indexOf(normalizarTexto_(base)) === 0) resto = nome.slice(base.length).trim();
  var marca = String(p.brand || '').trim();
  if (marca && normalizarTexto_(resto).indexOf(normalizarTexto_(marca)) === 0) resto = resto.slice(marca.length).trim();
  return resto;
}

function buscarCores_(p, cep) {
  var base = nomeBaseModelo_(p);
  if (!base || base.split(/\s+/).length < 3) return [];
  var url = 'https://secure.decathlon.com.br/api/catalog_system/pub/products/search?ft=' +
    encodeURIComponent(base) + '&_from=0&_to=29';
  var resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: { 'User-Agent': 'Mozilla/5.0' } });
  var codigoHttp = resp.getResponseCode();
  if (codigoHttp !== 200 && codigoHttp !== 206) return []; // VTEX responde 206 na busca
  var data = JSON.parse(resp.getContentText()) || [];
  var baseNorm = normalizarTexto_(base);
  var vistos = {};
  var irmaos = data.filter(function (x) {
    var cod = String(x.productReference || '');
    if (!cod || cod === String(p.productReference || '') || vistos[cod]) return false;
    if (normalizarTexto_(x.brand || '') !== normalizarTexto_(p.brand || '')) return false;
    if (normalizarTexto_(nomeBaseModelo_(x)) !== baseNorm) return false;
    vistos[cod] = true;
    return true;
  }).slice(0, 12);
  if (!irmaos.length) return [];
  var estoque = simularEstoque_(irmaos, cep) || {};
  return irmaos.map(function (x) {
    var m = montarProduto_(x, estoque);
    return {
      codigo: m.codigo, nome: m.nome, cor: corDoNome_(x) || m.cor, imagem: m.imagem,
      valor: m.valor, valorPix: m.valorPix, url: m.url,
      semEstoque: m.semEstoque, exclusivoSiteApp: m.exclusivoSiteApp
    };
  });
}

// Esporte do item: o VTEX guarda em especificações como "Esporte" e
// "Grupo de Esporte" (ex.: Trilha e Trekking / Montanha). As categorias
// vão junto como reserva para a página montar o selo.
function esporteProduto_(p) {
  var valores = function (nomes) {
    var alvo = nomes.map(function (n) { return normalizarTexto_(n); });
    var coletar = function (v) {
      if (Array.isArray(v)) {
        var out = [];
        v.forEach(function (x) { out = out.concat(coletar(x)); });
        return out;
      }
      if (v && typeof v === 'object') return coletar(v.value || v.values || v.name || '');
      var txt = String(v || '').trim();
      return txt ? [txt] : [];
    };
    var chaves = Object.keys(p || {});
    for (var i = 0; i < chaves.length; i++) {
      if (alvo.indexOf(normalizarTexto_(chaves[i])) > -1) {
        var vals = coletar(p[chaves[i]]);
        if (vals.length) return vals;
      }
    }
    var grupos = (p && (p.allSpecificationsGroups || p.specificationGroups)) || [];
    for (var j = 0; j < grupos.length; j++) {
      var specs = (grupos[j] && grupos[j].specifications) || [];
      for (var k = 0; k < specs.length; k++) {
        var spec = specs[k] || {};
        if (alvo.indexOf(normalizarTexto_(spec.name || spec.Name || '')) > -1) {
          var vals2 = coletar(spec.values || spec.Values || spec.value || spec.Value || '');
          if (vals2.length) return vals2;
        }
      }
    }
    return [];
  };
  return {
    esporte: valores(['Esporte', 'Modalidade', 'Esporte principal'])[0] || '',
    grupoEsporte: valores(['Grupo de Esporte', 'Grupo Esporte', 'Universo', 'Departamento'])[0] || '',
    categorias: (p && p.categories) || []
  };
}

function normalizarTexto_(v) {
  return String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

// Características do produto (cards "Características" do site):
// o VTEX traz em beneficiosDoProduto um HTML com ícone, título e texto.
function caracteristicas_(p) {
  var html = String((p.beneficiosDoProduto && p.beneficiosDoProduto[0]) || '');
  if (!html) return [];
  var limpar = function (t) {
    return String(t || '').replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ').trim();
  };
  var lista = [];
  var re = /<img[^>]*src="([^"]*)"[^>]*>[\s\S]*?<h3[^>]*>([\s\S]*?)<\/h3>\s*<p[^>]*>([\s\S]*?)<\/p>/g;
  var m;
  while ((m = re.exec(html)) !== null) {
    var titulo = limpar(m[2]);
    var texto = limpar(m[3]);
    if (titulo) lista.push({ titulo: titulo, texto: texto, icone: m[1] || '' });
  }
  if (!lista.length) {
    // formato diferente: tenta só título + texto, sem ícone
    var re2 = /<h3[^>]*>([\s\S]*?)<\/h3>\s*<p[^>]*>([\s\S]*?)<\/p>/g;
    while ((m = re2.exec(html)) !== null) {
      var t2 = limpar(m[1]);
      if (t2) lista.push({ titulo: t2, texto: limpar(m[2]), icone: '' });
    }
  }
  return lista;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// ---------- Produtos salvos na planilha ----------

function abaSalvos_() {
  var ss = SpreadsheetApp.openById(PLANILHA_ID_);
  var aba = ss.getSheetByName(ABA_SALVOS_);
  if (!aba) {
    aba = ss.insertSheet(ABA_SALVOS_);
    aba.getRange(1, 1, 1, CABECALHO_SALVOS_.length).setValues([CABECALHO_SALVOS_]);
  } else if (aba.getLastRow() === 0) {
    aba.getRange(1, 1, 1, CABECALHO_SALVOS_.length).setValues([CABECALHO_SALVOS_]);
  } else {
    // Completa o cabeçalho de abas antigas (Esporte / Grupo de Esporte).
    var cab = aba.getRange(1, 1, 1, CABECALHO_SALVOS_.length).getValues()[0];
    for (var c = 0; c < CABECALHO_SALVOS_.length; c++) {
      if (!String(cab[c] || '').trim()) aba.getRange(1, c + 1).setValue(CABECALHO_SALVOS_[c]);
    }
  }
  return aba;
}

function agoraSP_() {
  return Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'dd/MM/yyyy HH:mm:ss');
}

function textoData_(v) {
  if (v instanceof Date) {
    return Utilities.formatDate(v, 'America/Sao_Paulo', 'dd/MM/yyyy HH:mm:ss');
  }
  return String(v == null ? '' : v);
}

function listarSalvos_() {
  try {
    var aba = abaSalvos_();
    var valores = aba.getDataRange().getValues();
    var salvos = [];
    for (var i = 1; i < valores.length; i++) {
      var r = valores[i];
      if (!String(r[3] || '').trim() && !String(r[4] || '').trim()) continue;
      salvos.push({
        dataHora: textoData_(r[0]),
        quemSalvou: String(r[1] || ''),
        secao: String(r[2] || ''),
        codigo: String(r[3] || ''),
        produto: String(r[4] || ''),
        valor: r[5] === '' || r[5] == null ? null : Number(r[5]),
        valorPix: r[6] === '' || r[6] == null ? null : Number(r[6]),
        imagem: String(r[7] || ''),
        link: String(r[8] || ''),
        esporte: String(r[9] || ''),
        grupoEsporte: String(r[10] || '')
      });
    }
    return json_({ ok: true, salvos: salvos });
  } catch (err) {
    return json_({ ok: false, erro: 'listar', detalhe: String(err) });
  }
}

function salvarProduto_(params) {
  var quemSalvou = String(params.quemSalvou || '').trim();
  var secao = String(params.secao || '').trim() || 'Sem seção';
  var codigo = String(params.codigo || '').trim();
  var produto = String(params.produto || '').trim();
  if (!quemSalvou || !codigo || !produto) {
    return json_({ ok: false, erro: 'parametros', detalhe: 'quemSalvou, codigo e produto são obrigatórios' });
  }
  var valor = params.valor === undefined || params.valor === '' ? '' : Number(params.valor);
  var valorPix = params.valorPix === undefined || params.valorPix === '' ? '' : Number(params.valorPix);
  if (valor !== '' && isNaN(valor)) valor = '';
  if (valorPix !== '' && isNaN(valorPix)) valorPix = '';
  var linha = [
    agoraSP_(), quemSalvou, secao, codigo, produto, valor, valorPix,
    String(params.imagem || '').trim(), String(params.link || '').trim(),
    String(params.esporte || '').trim(), String(params.grupoEsporte || '').trim()
  ];

  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    var aba = abaSalvos_();
    var valores = aba.getDataRange().getValues();
    for (var i = 1; i < valores.length; i++) {
      if (String(valores[i][3] || '').trim() === codigo &&
          String(valores[i][2] || '').trim() === secao &&
          String(valores[i][1] || '').trim() === quemSalvou) {
        aba.getRange(i + 1, 1, 1, linha.length).setValues([linha]);
        return json_({ ok: true, atualizado: true });
      }
    }
    aba.appendRow(linha);
    return json_({ ok: true, atualizado: false });
  } catch (err) {
    return json_({ ok: false, erro: 'salvar', detalhe: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function removerProduto_(params) {
  var codigo = String(params.codigo || '').trim();
  var secao = String(params.secao || '').trim();
  var quemSalvou = String(params.quemSalvou || '').trim();
  if (!codigo) {
    return json_({ ok: false, erro: 'parametros', detalhe: 'codigo é obrigatório' });
  }
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    var aba = abaSalvos_();
    var valores = aba.getDataRange().getValues();
    var removidos = 0;
    for (var i = valores.length - 1; i >= 1; i--) {
      if (String(valores[i][3] || '').trim() !== codigo) continue;
      if (secao && String(valores[i][2] || '').trim() !== secao) continue;
      if (quemSalvou && String(valores[i][1] || '').trim() !== quemSalvou) continue;
      aba.deleteRow(i + 1);
      removidos++;
    }
    return json_({ ok: true, removidos: removidos });
  } catch (err) {
    return json_({ ok: false, erro: 'remover', detalhe: String(err) });
  } finally {
    lock.releaseLock();
  }
}
