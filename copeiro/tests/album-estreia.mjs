// node --test copeiro/tests/album-estreia.mjs
// Playwright opcional. Use playwright-core disponível ao Node ou, no PowerShell,
// $env:PLAYWRIGHT_CORE_PATH = 'C:\ferramentas\node_modules\playwright-core'
// Usa Edge no Windows. PLAYWRIGHT_CHANNEL=chrome seleciona outro canal instalado.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const externo = process.env.PLAYWRIGHT_CORE_PATH;
const { chromium } = await import(externo ? pathToFileURL(resolve(externo, 'index.mjs')) : 'playwright-core');
const raiz = fileURLToPath(new URL('../', import.meta.url));
const tipos = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json'
};
const servidor = createServer((req, res) => {
  const rota = new URL(req.url, 'http://127.0.0.1').pathname;
  const arquivo = resolve(raiz, rota === '/' ? 'index.html' : '.' + rota);
  const tipo = tipos[extname(arquivo)];
  if (req.method === 'GET' && arquivo.startsWith(raiz) && tipo) {
    try {
      const conteudo = readFileSync(arquivo);
      res.writeHead(200, { 'Content-Type': tipo, 'Cache-Control': 'no-store' }).end(conteudo);
      return;
    } catch { /* 404 */ }
  }
  res.writeHead(404).end();
});
let navegador, origin;
before(async () => {
  await new Promise(ok => servidor.listen(0, '127.0.0.1', ok));
  origin = 'http://127.0.0.1:' + servidor.address().port;
  const channel = process.env.PLAYWRIGHT_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined);
  navegador = await chromium.launch({ channel });
});
after(async () => {
  await navegador?.close();
  servidor.close();
});

// Backup sintético anterior à estreia. Seis pacotes conquistados, quatro já abertos.
const blocos = Array.from({ length: 10 }, (_, i) => {
  const inicio = Date.UTC(2026, 11, i + 1, 14);
  return { id: 'b'+i, inicio, fim: inicio + 1800000, minutos: 30, assunto: 'Simulado '+i,
    cicloId: 'c', cicloNome: 'Copa Tricolor' };
});
const colagens = Object.fromEntries(['bumbo', 'escalacao', 'faixa', 'gramado', 'apito', 'radio',
  'refletores', 'estadio'].map(item => ['col-' + item, '2026-12-14']));
const anterior = {
  versao: 3, blocos,
  temporadas: [{ id: 't', nome: 'Temporada 2026', modelo: 'livre-mao', criadaEm: '2026-12-01' }],
  ciclos: [{ id: 'c', nome: 'Copa Tricolor', inicio: '2026-12-01', fimPrevisto: '2026-12-28',
    temporadaId: 't', album: { tipo: 'padrao', semente: 228, pacotes: 6, abertos: 4, colagens } }]
};

async function abrir(t, dados) {
  const storageState = dados && { cookies: [], origins: [{ origin, localStorage: [
    { name: 'copeiro.v1', value: JSON.stringify(dados) }
  ] }] };
  const pagina = await navegador.newPage({ storageState, hasTouch: true,
    viewport: { width: 834, height: 1112 }, timezoneId: 'America/Sao_Paulo', reducedMotion: 'no-preference' });
  const erros = [];
  pagina.on('pageerror', e => erros.push(e.message));
  t.after(async () => { await pagina.close(); assert.deepEqual(erros, []); });
  pagina.setDefaultTimeout(10000);
  await pagina.clock.setFixedTime(new Date('2026-12-15T15:00:00Z'));
  await pagina.goto(origin, { waitUntil: 'networkidle' });
  return pagina;
}

const album = '#abas [data-tela="album"]';
test('Um bloco de estreia de 5 minutos começa no Foco e sobrevive à recarga', async t => {
  const p = await abrir(t);
  await p.tap('#boasVindas input[value="5"]');
  assert.equal(await p.innerText('#boasComecar'), 'Começar 5 min');
  await p.tap('#boasComecar');
  assert.equal(await p.isVisible('#boasVindas'), false);
  assert.equal(await p.innerText('#tempoTexto'), '05:00');
  await p.reload({ waitUntil: 'networkidle' });
  assert.equal(await p.isVisible('#boasVindas'), false);
  assert.equal(await p.innerText('#tempoTexto'), '05:00');
});

test('Explorar o app dispensa as boas-vindas inclusive na próxima visita', async t => {
  const p = await abrir(t);
  assert.ok(await p.isVisible('#boasVindas'), 'Primeiro acesso sem boas-vindas');
  await p.tap('#boasExplorar');
  await p.locator('#boasVindas').waitFor({ state: 'hidden' });
  await p.reload({ waitUntil: 'networkidle' });
  assert.equal(await p.isVisible('#boasVindas'), false);
  await p.tap(album);
  await p.locator('#albumVazio').waitFor();
});

test('A estreia protege o seletor de backup de uma atualização e pede confirmação', async t => {
  const p = await abrir(t);
  assert.equal(await p.evaluate(() => podeTrocarDeVersao()), false);
  const seletor = p.waitForEvent('filechooser');
  await p.tap('#boasRestaurar');
  await (await seletor).setFiles({ name: 'simulado.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(anterior)) });
  await p.getByText('Importar backup?', { exact: true }).waitFor();
  assert.equal(await p.isVisible('#boasVindas'), false);
  await p.getByRole('button', { name: 'Cancelar', exact: true }).tap();
  assert.equal(await p.evaluate(() => podeTrocarDeVersao()), true);
  await p.tap(album);
  await p.locator('#albumVazio').waitFor();
});

test('Girar o tablet em outra aba sincroniza as folhas e o foco acompanha o atalho', async t => {
  const p = await abrir(t, anterior);
  await p.setViewportSize({ width: 1112, height: 834 });
  await p.tap(album);
  assert.equal(await p.innerText('#cadernoConta'), '1–2 / 11');
  await p.locator('.album-atalhos button').filter({ hasText: 'Palco da Copa' }).tap();
  assert.equal(await p.innerText('#cadernoConta'), '3–4 / 11');
  assert.match(await p.locator('.folha-album:focus').getAttribute('aria-label'), /Palco da Copa/);
  await p.tap('#abas [data-tela="foco"]');
  await p.setViewportSize({ width: 834, height: 1112 });
  await p.tap(album);
  assert.equal(await p.innerText('#cadernoConta'), '4 / 11');
});

test('Quem já estuda chega direto ao app e pode ampliar a arte das coladas', async t => {
  const p = await abrir(t, anterior);
  assert.equal(await p.isVisible('#boasVindas'), false);
  await p.tap(album);
  await p.tap('#btIndiceAlbum');
  await p.locator('#cadernoFolhas [data-folha]').filter({ hasText: 'Copa Tricolor' }).first().tap();
  await p.tap('#btProximaPagina');
  await p.tap('#cadernoFolhas .fig.colada[data-espaco="col-estadio"]');
  assert.match(await p.innerText('#modalTitulo'), /Estádio/);
  const arte = p.locator('#modalDetalhe img');
  assert.ok(await arte.isVisible(), 'A figurinha ampliada precisa exibir a arte');
  await arte.evaluate(img => img.decode());
});

test('A arte neutra cabe no detalhe e a retrospectiva mostra a contagem de dias', async t => {
  const p = await abrir(t, { ...anterior, prefs: { tema: 'neutro', animacoes: false } });
  await p.setViewportSize({ width: 1112, height: 834 });
  await p.tap(album);
  await p.locator('.album-atalhos button').filter({ hasText: 'Palco da Copa' }).tap();
  await p.tap('#cadernoFolhas [data-espaco="col-estadio"]');
  const desenho = p.locator('#modalDetalhe .album-neutro svg');
  await desenho.waitFor();
  const cabe = await desenho.evaluate(svg =>
    svg.getBoundingClientRect().bottom <= svg.parentElement.getBoundingClientRect().bottom + 1);
  await p.getByRole('button', {name: 'Fechar', exact: true}).last().tap();
  for (let i = 0; i < 4; i++) await p.tap('#btProximaPagina');
  assert.equal(await p.locator('#cadernoFolhas .taca-dados b').nth(1).innerText(), '10');
  assert.ok(cabe, 'O SVG neutro ultrapassa o espaço da arte no detalhe');
});

test('Uma temporada ainda sem Copa permite retornar à coleção em curso', async t => {
  const vazia = { id: 'vazia', nome: 'Próxima temporada', modelo: 'livre-mao', criadaEm: '2026-12-14' };
  const p = await abrir(t, { ...anterior, temporadas: [...anterior.temporadas, vazia] });
  await p.tap(album);
  await p.tap('#albumTemporadas [data-temporada="vazia"]');
  assert.equal(await p.isVisible('#albumVazio'), true);
  assert.equal(await p.isVisible('#albumTemporadas'), true);
  await p.tap('#albumTemporadas [data-temporada="t"]');
  assert.equal(await p.innerText('#albumCopa'), 'Copa Tricolor');
});

test('O pacote da Copa passada não abre figurinhas da Copa em curso', async t => {
  const antiga = { id: 'anterior', temporadaId: 't', nome: 'Copa de novembro',
    // A prorrogação termina antes dos dez dias de estudo de dezembro.
    inicio: '2026-10-22', fimPrevisto: '2026-11-18', fimReal: '2026-11-18',
    album: { tipo: 'padrao', semente: 228, pacotes: 1, abertos: 0, colagens: {} } };
  const p = await abrir(t, { ...anterior, ciclos: [antiga, ...anterior.ciclos] });
  await p.tap(album);
  await p.tap('#btIndiceAlbum');
  await p.getByRole('button', { name: /Copa de novembro/ }).tap();
  assert.equal(await p.innerText('#albumCopa'), 'Copa de novembro');
  assert.equal(await p.innerText('#pacoteTitulo'), '1 pacote pra abrir');
  await p.tap('#btAbrirPacote');
  await p.tap('#btPularRevelacao');
  await p.tap('#btFecharRevelacao');
  assert.equal(await p.innerText('#albumCopa'), 'Copa de novembro');
  assert.equal(await p.isVisible('#btAbrirPacote'), false);
  await p.tap('#btCapaAlbum');
  assert.equal(await p.innerText('#albumCopa'), 'Copa Tricolor');
  assert.equal(await p.innerText('#pacoteTitulo'), '2 pacotes pra abrir');
});

test('Pular de imediato revela o par correto em dois pacotes e preserva a coleção offline', async t => {
  const p = await abrir(t, anterior);
  await p.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 20000 });
  await p.tap(album);
  const pares = [];
  for (const botao of ['#btAbrirPacote', '#btProximoPacote']) {
    await p.tap(botao);
    assert.ok(await p.isVisible('#revelacaoPacote'), 'Pular deve acontecer antes da revelação automática');
    await p.tap('#btPularRevelacao');
    await p.locator('#btFecharRevelacao').waitFor();
    if (!pares.length) assert.match(await p.innerText('#revelacaoProgresso'), /1 pacote pra abrir/);
    pares.push(await p.locator('#revelacaoFigs .fig.colada h4:visible').allInnerTexts());
  }
  await p.tap('#btFecharRevelacao');
  await p.context().setOffline(true);
  const resposta = await p.reload({ waitUntil: 'networkidle' });
  assert.ok(resposta.fromServiceWorker(), 'A recarga sem rede deve usar o service worker');
  await p.tap(album);
  await p.tap('#btCapaAlbum');
  assert.match(await p.innerText('#tela-album'), /20\s*(?:de|\/)\s*30/);
  assert.equal(await p.isVisible('#btAbrirPacote'), false);
  await p.tap('#abas [data-tela="progresso"]');
  await p.tap('#tela-progresso [data-ir="historico"]');
  const assuntos = await p.locator('#listaTudo .assunto').allInnerTexts();
  assert.deepEqual(assuntos.map(s => s.split('\n')[0]), blocos.map(b => b.assunto).reverse());
  assert.deepEqual(pares, [['Túnel do Vestiário', 'Bandeirão'], ['Ingresso', 'Mosaico']]);
});

test('Guia opcional mantém a duração, não grava progresso e aceita Escape', async t => {
  const p = await abrir(t);
  await p.tap('#boasVindas input[value="15"]');
  const antes = await p.evaluate(() => localStorage.getItem('copeiro.v1'));
  assert.ok(await p.isVisible('#boasGuia'));
  await p.tap('#boasGuia');
  assert.equal(await p.evaluate(() => podeTrocarDeVersao()), false);
  await p.tap('[data-grupo-guia="campanha"]');
  assert.match(await p.innerText('#guiaLista'), /10 min/);
  await p.tap('[data-grupo-guia="app"]');
  assert.match(await p.innerText('#guiaLista'), /backup/i);
  await p.keyboard.press('Escape');
  assert.equal(await p.innerText('#boasComecar'), 'Começar 15 min');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'boasGuia');
  assert.equal(await p.evaluate(() => localStorage.getItem('copeiro.v1')), antes);
  await p.tap('#boasComecar');
  assert.equal(await p.innerText('#tempoTexto'), '15:00');
  await p.tap('#btTelaArena');
  await p.tap('#abas [data-tela="mais"]');
  await p.tap('#maisGuia');
  assert.equal(await p.isVisible('#boasVindas'), false);
  assert.equal(await p.innerText('#tempoTexto'), '15:00');
});

test('O guia acompanha a barra personalizada e encaminha para as ferramentas do app', async t => {
  const p = await abrir(t, { ...anterior, prefs: {
    orientacaoMaisVista: true, abasPrincipais: ['historico', 'tabela', 'estante']
  } });
  const rotas = {
    estudo: ['foco', 'cartas', 'residencia', 'performance'],
    campanha: ['progresso', 'album', 'estante', 'tabela'],
    app: ['historico', 'abas', 'config', 'config:dados']
  };
  for (const [grupo, entradas] of Object.entries(rotas)) {
    for (const ir of entradas) {
      await p.tap('#abas [data-tela="mais"]');
      await p.tap('#maisGuia');
      await p.tap('[data-grupo-guia="' + grupo + '"]');
      const alvo = p.locator('#guiaLista [data-ir="' + ir + '"]');
      if (ir === 'cartas') assert.match(await alvo.innerText(), /Mais.*Cartas/i);
      if (ir === 'historico') assert.doesNotMatch(await alvo.innerText(), /Mais.*Histórico/i);
      await alvo.tap();
      assert.equal(await p.isVisible('#boasVindas'), false);
      assert.ok(await p.isVisible('#tela-' + ir.split(':')[0]), ir);
      if (ir === 'config:dados') assert.ok(await p.isVisible('[data-cat="dados"]'));
    }
  }
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('copeiro.v1')).blocos.length), 10);
});

test('Carta de exemplo ensina a virada sem entrar no baralho ou contar revisões', async t => {
  const p = await abrir(t);
  await p.tap('#boasGuia');
  await p.tap('#guiaLista [data-ir="cartas"]');
  const antes = await p.evaluate(() => localStorage.getItem('copeiro.v1'));
  assert.equal(await p.isVisible('#exemploVerso'), false);
  await p.tap('#exemploVirar');
  assert.equal(await p.isVisible('#exemploVerso'), true);
  await p.tap('#exemploVirar');
  assert.equal(await p.isVisible('#exemploVerso'), false);
  assert.equal(await p.evaluate(() => localStorage.getItem('copeiro.v1')), antes);
  await p.tap('#btNovaCarta');
  await p.fill('#campoFrente', 'Pergunta real');
  await p.fill('#campoVerso', 'Resposta real');
  await p.tap('#btSalvarCarta');
  assert.equal(await p.isVisible('#exemploCarta'), false);
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('copeiro.v1')).cartas.length), 1);
});

test('Primeiro apito final na Arena abre a visão geral com o bloco concluído', async t => {
  const p = await abrir(t);
  await p.tap('#boasExplorar');
  await p.tap('#abas [data-tela="progresso"]');
  await p.tap('#abaClinica');
  await p.tap('#abas [data-tela="mais"]');
  await p.tap('[data-ir="boas-vindas"]');
  await p.tap('#boasVindas input[value="5"]');
  await p.tap('#boasComecar');
  await p.clock.setFixedTime(new Date('2026-12-15T15:05:01Z'));
  await p.getByRole('button', { name: 'Ver meu progresso', exact: true }).tap();
  assert.equal(await p.isVisible('#pgGeral'), true);
  assert.equal(await p.innerText('#vitalicioBlocos'), '1');
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('copeiro.v1')).blocos[0].minutos), 5);
});

test('Guia e atalhos funcionam offline por teclado sem repetir a estreia', async t => {
  const p = await abrir(t);
  await p.tap('#boasExplorar');
  await p.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await p.context().setOffline(true);
  const resposta = await p.reload({ waitUntil: 'load' });
  assert.ok(resposta.fromServiceWorker());
  assert.equal(await p.isVisible('#boasVindas'), false);
  await p.tap('#abas [data-tela="mais"]');
  await p.locator('#maisGuia').press('Enter');
  await p.locator('[data-grupo-guia="app"]').press('Space');
  await p.locator('#guiaLista [data-ir="historico"]').press('Enter');
  assert.ok(await p.isVisible('#historicoFoco'));
  assert.ok(await p.evaluate(() => document.activeElement.closest('#tela-historico') !== null));
  await p.keyboard.press('Tab');
  await p.locator('#historicoFoco').press('Enter');
  assert.ok(await p.isVisible('#tela-foco'));
  await p.tap('#abas [data-tela="mais"]');
  await p.tap('#maisGuia');
  await p.keyboard.press('Escape');
  assert.equal(await p.isVisible('#boasVindas'), false);
  assert.equal(await p.evaluate(() => document.activeElement.id), 'maisGuia');
});

test('Acesso direto ao Caso do Dia mantém o destino em uma instalação nova', async t => {
  const p = await navegador.newPage({ viewport: { width: 1112, height: 834 } });
  t.after(() => p.close());
  await p.goto(origin + '/?residencia=1', { waitUntil: 'networkidle' });
  assert.equal(await p.isVisible('#boasVindas'), false);
  assert.ok(await p.isVisible('#tela-residencia'));
});
