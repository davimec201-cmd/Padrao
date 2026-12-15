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
