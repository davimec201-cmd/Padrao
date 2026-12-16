// node --test copeiro/tests/cartas.mjs
// Playwright local ou PLAYWRIGHT_CORE_PATH apontando para a pasta playwright-core.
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

const hoje = '2026-12-15';
const aba = '#abas [data-tela="cartas"]';
const base = {
  criadaEm: '2026-12-01', proximaEm: hoje, nivel: 1, vezes: 0,
  guardada: false, cicloId: null, cicloNome: null, ultimaEm: null, travei: 0, quase: 0, mandeiBem: 0
};
const bioma = { ...base, id: 'bio', assunto: 'Geografia', nivel: 2, proximaEm: '2026-12-14',
  frente: 'Qual é o maior bioma do Brasil?', verso: 'A Amazônia.' };
const lacuna = { ...base, id: 'hist', assunto: 'História do Brasil',
  frente: 'A República foi proclamada em {{1889}}.', verso: '' };
const guardada = { ...base, id: 'rio', assunto: 'Geografia', nivel: 3, guardada: true,
  frente: 'Qual rio atravessa o Pantanal?', verso: 'Rio Paraguai.', proximaEm: '2026-12-22' };

async function abrir(t, cartas, extras = {}) {
  const dados = { versao: 3, blocos: [], cartas, ...extras };
  const storageState = { cookies: [], origins: [{ origin, localStorage: [
    { name: 'copeiro.v1', value: JSON.stringify(dados) }
  ] }] };
  const p = await navegador.newPage({ storageState, hasTouch: true,
    viewport: { width: 834, height: 1112 }, timezoneId: 'America/Sao_Paulo' });
  const erros = [];
  p.on('pageerror', e => erros.push(e.message));
  t.after(async () => { await p.close(); assert.deepEqual(erros, []); });
  p.setDefaultTimeout(10000);
  await p.clock.setFixedTime(new Date(hoje + 'T15:00:00Z'));
  await p.goto(origin, { waitUntil: 'networkidle' });
  await p.tap(aba);
  return p;
}

function backup(p) {
  return p.evaluate(() => {
    const { cartas, revisoesPorDia } = JSON.parse(localStorage.getItem('copeiro.v1'));
    return { cartas, revisoesPorDia };
  });
}

async function avaliar(p, nota) {
  await p.tap('#cartaoRevisao');
  await p.tap('#notasRevisao [data-nota="' + nota + '"]');
}

test('Busca por assunto sem acentos, sem expor verso ou lacunas na lista', async t => {
  const p = await abrir(t, [bioma, lacuna, guardada]);
  const lista = p.locator('#listaBaralho');
  assert.doesNotMatch(await lista.innerText(), /Amazônia|1889|Pantanal/);
  await p.fill('#buscaCartas', 'HISTORIA');
  assert.match(await lista.innerText(), /República/);
  assert.doesNotMatch(await lista.innerText(), /bioma|1889/);
  await p.fill('#buscaCartas', 'maior bioma');
  assert.match(await lista.innerText(), /Geografia/);
  assert.doesNotMatch(await lista.innerText(), /República/);
  await p.fill('#buscaCartas', '');
  await p.tap('#filtrosBaralho [data-filtro="guardadas"]');
  assert.match(await lista.innerText(), /Pantanal/);
  assert.doesNotMatch(await lista.innerText(), /bioma|República|Paraguai/);
  await lista.locator('[data-abrir="rio"]').first().tap();
  assert.equal(await p.inputValue('#campoVerso'), guardada.verso);
});

test('Travei recoloca a carta no fim, Quase preserva o intervalo e Mandei bem aumenta o degrau', async t => {
  const p = await abrir(t, [lacuna, bioma]);
  await p.tap('#btRevisarFila');
  assert.equal(await p.innerText('#cartaFrente'), bioma.frente);
  assert.equal(await p.isVisible('#notasRevisao'), false);
  await avaliar(p, 0);
  const primeira = (await backup(p)).cartas.find(c => c.id === bioma.id);
  assert.equal(primeira.nivel, 0);
  assert.equal(primeira.proximaEm, '2026-12-16');
  assert.match(await p.innerText('#cartaFrente'), /República/);
  assert.doesNotMatch(await p.innerText('#cartaFrente'), /1889/);
  await p.tap('#btVirarCarta');
  assert.match(await p.innerText('#cartaFrente'), /1889/);
  await p.tap('#notasRevisao [data-nota="1"]');
  assert.equal(await p.innerText('#cartaFrente'), bioma.frente);
  await avaliar(p, 2);
  const { cartas, revisoesPorDia } = await backup(p);
  assert.equal(revisoesPorDia[hoje], 3);
  assert.deepEqual(cartas.map(c => [c.id, c.nivel, c.proximaEm, c.vezes, c.travei, c.quase, c.mandeiBem]), [
    ['hist', 1, '2026-12-17', 1, 0, 1, 0],
    ['bio', 1, '2026-12-17', 2, 1, 0, 1]
  ]);
});

test('Treino livre de carta guardada conta a revisão e preserva estado, data e degrau', async t => {
  const p = await abrir(t, [bioma, guardada]);
  await p.tap('#btRevisarLivre');
  await p.locator('#modalBotoes button').filter({ hasText: /guardadas|antigas/i }).tap();
  assert.equal(await p.innerText('#cartaFrente'), guardada.frente);
  await avaliar(p, 2);
  const { cartas, revisoesPorDia } = await backup(p);
  assert.deepEqual(cartas, [bioma, { ...guardada, vezes: 1, mandeiBem: 1, ultimaEm: hoje }]);
  assert.equal(revisoesPorDia[hoje], 1);
});

test('O teto da fila permite continuar e a revisão de uma carta da Copa respeita a data da prova', async t => {
  const p = await abrir(t, [{ ...bioma, cicloId: 'c', nivel: 3 }, lacuna], {
    prefs: { tetoCartas: 1, abasPrincipais: ['cartas', 'progresso', 'album'] },
    temporadas: [{ id: 't', nome: 'Temporada de teste', modelo: 'livre-mao', criadaEm: '2026-11-23' }],
    ciclos: [{ id: 'c', nome: 'Copa Tricolor', temporadaId: 't', inicio: '2026-11-23', fimPrevisto: '2026-12-20' }]
  });
  await p.tap('#btRevisarFila');
  await avaliar(p, 2);
  assert.equal((await backup(p)).cartas[0].proximaEm, '2026-12-20');
  await p.tap('#btContinuarAlemTeto');
  assert.match(await p.innerText('#cartaFrente'), /República/);
  await avaliar(p, 1);
  assert.equal((await backup(p)).revisoesPorDia[hoje], 2);
});

test('A data editada na revisão é preservada ao voltar ao baralho', async t => {
  const p = await abrir(t, [bioma]);
  await p.tap('#btRevisarFila');
  await p.tap('#btEditarNoRevisor');
  await p.fill('#campoProxima', '2026-12-24');
  await p.tap('#btSalvarCarta');
  assert.equal(await p.isVisible('#painelRevisor'), false);
  assert.equal((await backup(p)).cartas[0].proximaEm, '2026-12-24');
  assert.equal(await p.isVisible('#btRevisarFila'), false);
});

test('Apagar na revisão e cancelar uma nova carta não reabre a sessão apagada', async t => {
  const p = await abrir(t, [bioma]);
  await p.tap('#btRevisarFila');
  await p.tap('#btEditarNoRevisor');
  await p.tap('#btApagarCarta');
  await p.locator('#modalBotoes button').filter({ hasText: 'Apagar' }).tap();
  await p.tap('#btNovaCarta');
  await p.tap('#btCancelarCarta');
  assert.equal(await p.isVisible('#painelRevisor'), false);
  assert.equal(await p.isVisible('#btNovaCarta'), true);
  assert.deepEqual((await backup(p)).cartas, []);
});

test('Criar lacuna em paisagem atualiza a prévia e a nova carta sobrevive à recarga offline', async t => {
  const p = await abrir(t, []);
  await p.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 20000 });
  await p.setViewportSize({ width: 1112, height: 834 });
  await p.tap('#btNovaCarta');
  const frente = p.locator('#campoFrente');
  await frente.fill('A capital do Brasil é Brasília.');
  await frente.evaluate(el => el.setSelectionRange(el.value.indexOf('Brasília'), el.value.length - 1));
  await p.tap('#btMarcarLacuna');
  assert.equal(await frente.inputValue(), 'A capital do Brasil é {{Brasília}}.');
  await p.fill('#campoAssuntoCarta', 'Geografia');
  const previa = p.locator('#previaCarta');
  assert.ok(await previa.isVisible());
  assert.match(await previa.innerText(), /capital do Brasil/);
  assert.doesNotMatch(await previa.innerText(), /Brasília/);
  await p.tap('#btSalvarCarta');
  await p.context().setOffline(true);
  const resposta = await p.reload({ waitUntil: 'networkidle' });
  assert.ok(resposta.fromServiceWorker());
  await p.tap(aba);
  assert.match(await p.innerText('#listaBaralho'), /capital do Brasil/);
  assert.doesNotMatch(await p.innerText('#listaBaralho'), /Brasília/);
  await p.tap('#btRevisarFila');
  await p.tap('#btVirarCarta');
  assert.match(await p.innerText('#cartaFrente'), /Brasília/);
});
