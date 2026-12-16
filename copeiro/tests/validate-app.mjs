import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const arena = fs.readFileSync(new URL('../arena.css', import.meta.url), 'utf8');
const progresso = fs.readFileSync(new URL('../progresso.css', import.meta.url), 'utf8');
const album = fs.readFileSync(new URL('../album.css', import.meta.url), 'utf8');
const cartas = fs.readFileSync(new URL('../cartas.css', import.meta.url), 'utf8');
const estreia = fs.readFileSync(new URL('../boas-vindas.css', import.meta.url), 'utf8');
const worker = fs.readFileSync(new URL('../service-worker.js', import.meta.url), 'utf8');

const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)];
assert.ok(scripts.length, 'index.html precisa conter o script principal');
const principal = scripts[scripts.length - 1][1];
new Function(principal);

function fonteDaFuncao(nome) {
  const inicio = principal.indexOf('function ' + nome + '(');
  assert.ok(inicio >= 0, 'função ausente: ' + nome);
  const abre = principal.indexOf('{', inicio);
  let nivel = 0;
  for (let i = abre; i < principal.length; i += 1) {
    if (principal[i] === '{') nivel += 1;
    if (principal[i] === '}') nivel -= 1;
    if (nivel === 0) return principal.slice(inicio, i + 1);
  }
  throw new Error('função não fechada: ' + nome);
}

const migracao = new Function(
  fonteDaFuncao('performanceNovo') + '\n' + fonteDaFuncao('normalizaPerformance') +
  '\nreturn { performanceNovo, normalizaPerformance };'
)();
const legado = migracao.normalizaPerformance(undefined);
assert.equal(legado.ativo, false);
assert.deepEqual(legado.atividades, []);
const parcial = migracao.normalizaPerformance({ ativo: true, contexto: { ambiente: 'casa' } });
assert.equal(parcial.ativo, true);
assert.equal(parcial.contexto.ambiente, 'casa');
assert.deepEqual(parcial.contexto.preferidas, []);
assert.deepEqual(parcial.contexto.diasTreino, []);

const migracaoCenario = new Function(
  'const estado = { prefs: {} };\n' + fonteDaFuncao('normalizaRio') + '\n' +
  fonteDaFuncao('cenarioDeFoco') +
  '\nreturn { normalizaRio, escolhe(prefs) { estado.prefs = prefs; return cenarioDeFoco(); } };'
)();
assert.deepEqual(migracaoCenario.normalizaRio({ pedras: 4, proximaAcao: 'Ler a questão' }),
  { pedras: 4, reflexoes: 0, proximaAcao: 'Ler a questão' });
assert.equal(migracaoCenario.escolhe({ cenarioRio: true }), 'vale');
assert.equal(migracaoCenario.escolhe({ cenarioRio: false }), 'classico');
assert.equal(migracaoCenario.escolhe({ cenarioRio: false, cenarioFoco: 'desconhecido' }), 'classico');
for (const cenarioFoco of ['arena', 'vale', 'rio', 'classico']) {
  assert.ok(html.includes(`data-cenario-foco="${cenarioFoco}"`), 'cenário ausente nos ajustes: ' + cenarioFoco);
  for (const cenarioRio of [true, false]) {
    assert.equal(migracaoCenario.escolhe({ cenarioRio, cenarioFoco }), cenarioFoco);
  }
}
const anotacao = 'a'.repeat(120);
assert.equal(migracaoCenario.normalizaRio({ proximaAcao: anotacao + 'b' }).proximaAcao, anotacao);

// A captura durante o foco só edita o próximo bloco, inclusive em falha de armazenamento.
const emCampo = { timer: { acaoRio: 'Ler' }, rio: { proximaAcao: 'Revisar' } };
const captura = new Function('estado', 'salvaEstado',
  fonteDaFuncao('gravaProximaAcaoArena') + '\nreturn gravaProximaAcaoArena;'
);
assert.equal(captura(emCampo, () => false)('Substituir'), false);
assert.equal(emCampo.rio.proximaAcao, 'Revisar');
const gravar = captura(emCampo, () => true);
assert.equal(gravar('  Próxima\nação  '), true);
assert.equal(emCampo.rio.proximaAcao, 'Próxima ação');
gravar(anotacao + 'b');
assert.equal(emCampo.rio.proximaAcao, anotacao);
gravar('   ');
assert.equal(emCampo.rio.proximaAcao, '');
assert.deepEqual(emCampo.timer, { acaoRio: 'Ler' });

// O resumo cobre sete datas locais, inclusive na virada de ano e sem blocos.
const resumoSemana = new Function('doisDig',
  ['chaveDia', 'dataDaChave', 'chaveMais', 'resumoSemanaFoco'].map(fonteDaFuncao).join('\n') +
  '\nreturn resumoSemanaFoco;'
)((n) => String(n).padStart(2, '0'));
const chaves = ['2025-12-29', '2025-12-30', '2025-12-31', '2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04'];
const semana = resumoSemana({
  '2025-12-28': 90, '2025-12-29': 30, '2025-12-31': 45, '2026-01-01': 0, '2026-01-04': 60, '2026-01-05': 25
}, '2026-01-04');
assert.deepEqual(semana.dias.map((d) => d.chave), chaves);
assert.deepEqual(semana.dias.map((d) => d.minutos), [30, 0, 45, 0, 0, 0, 60]);
assert.equal(semana.total, 135);
assert.equal(semana.ativos, 3);
assert.deepEqual(resumoSemana({}, '2026-01-04'), {
  dias: chaves.map((chave) => ({ chave, minutos: 0 })), total: 0, ativos: 0
});

const estadoTeste = { performance: { atividades: [{ id: 'a1' }, { id: 'a2' }] } };
const chamadas = [];
const exclusao = new Function('estado', 'registraEventoPerformance', 'salvaEstado', 'desenhaPerformance',
  'let ultimoRegistroDeAtividade = "a1";\n' + fonteDaFuncao('removeAtividadePerformance') +
  '\nremoveAtividadePerformance("a1"); return { estado, ultimoRegistroDeAtividade };'
)(estadoTeste, (tipo) => chamadas.push(tipo), () => chamadas.push('salvou'), () => chamadas.push('desenhou'));
assert.deepEqual(exclusao.estado.performance.atividades.map((a) => a.id), ['a2']);
assert.equal(exclusao.ultimoRegistroDeAtividade, null);
assert.deepEqual(chamadas, ['activity_deleted', 'salvou', 'desenhou']);

const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
const duplicados = ids.filter((id, i) => ids.indexOf(id) !== i);
// modalEntrada já era repetido no HTML de referência; esta entrega não amplia
// o problema nem o usa no módulo novo.
assert.deepEqual(duplicados.filter((id) => id !== 'modalEntrada'), [], 'IDs novos precisam ser únicos');

for (const id of [
  'tela-performance', 'performanceConvite', 'performancePainel', 'perfDuracoes',
  'perfSugestao', 'perfAtivo', 'perfListaAtividades', 'perfMarcos',
  'btAnotarArena', 'arenaTexto', 'arenaSalvar'
]) {
  assert.ok(ids.includes(id), 'elemento obrigatório ausente: ' + id);
}

const estilos = [...html.matchAll(/<style(?:\s[^>]*)?>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).concat(arena, progresso, album, cartas, estreia).join('\n');
let nivel = 0;
let comentario = false;
for (let i = 0; i < estilos.length; i += 1) {
  if (!comentario && estilos.slice(i, i + 2) === '/*') { comentario = true; i += 1; continue; }
  if (comentario && estilos.slice(i, i + 2) === '*/') { comentario = false; i += 1; continue; }
  if (comentario) continue;
  if (estilos[i] === '{') nivel += 1;
  if (estilos[i] === '}') nivel -= 1;
  assert.ok(nivel >= 0, 'CSS contém fechamento de bloco excedente');
}
assert.equal(nivel, 0, 'CSS contém bloco não fechado');

assert.match(html, /<script src="\.\/performance-protocols\.js"><\/script>/);
assert.ok(html.includes('href="./arena.css"'));
assert.ok(html.includes('href="./progresso.css"'));
assert.match(worker, /copeiro-v\d+/);
assert.match(html, /<link rel="preload" href="\.\/assets\/focus\/vale-dos-estudos\.webp" as="image">/);
assert.ok(html.includes('./assets/focus/rio-da-calma.webp'));
assert.match(html, /const DURACOES = \[5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60\]/);

// Captura a lista enviada a cache.addAll durante a instalação.
const eventos = {};
const self = {
  addEventListener(tipo, ouvinte) { eventos[tipo] = ouvinte; },
  clients: { matchAll: async () => [] }
};
let arquivos, instalacao;
const caches = { open: async () => ({ addAll(lista) { arquivos = lista; } }) };
new Function('self', 'caches', worker)(self, caches);
eventos.install({ waitUntil(promessa) { instalacao = promessa; } });
await instalacao;
assert.ok(arquivos.includes('./index.html'));
assert.ok(arquivos.includes('./arena.css'));
assert.ok(arquivos.includes('./progresso.css'));
for (const css of ['album.css', 'cartas.css', 'boas-vindas.css']) {
  assert.ok(arquivos.includes('./' + css) && html.includes('href="./' + css + '"'));
}
// As artes são selecionadas em tempo de execução, inclusive no modo offline.
const figurinhas = principal.match(/const FIGURINHAS = \{([\s\S]+?)\n\};/)[1];
const idsAlbum = [...figurinhas.matchAll(/'([a-z-]+)':\s+\{ nome:/g)].map(m => m[1]);
assert.equal(new Set(idsAlbum).size, 30);
for (const id of idsAlbum) assert.ok(arquivos.includes('./assets/album/' + id + '.svg'), id);
assert.ok(arquivos.includes('./performance-protocols.js'));
for (const caminho of arquivos) {
  if (caminho === './') continue;
  const arquivo = fs.statSync(new URL('../' + caminho, import.meta.url));
  assert.ok(arquivo.isFile() && arquivo.size > 0, 'arquivo offline vazio: ' + caminho);
}
for (const [caminho] of (html + '\n' + estilos).matchAll(/\.\/assets\/[^"'()\s?#]+/g)) {
  assert.ok(arquivos.includes(caminho), 'recurso ausente do cache offline: ' + caminho);
}

console.log(`validate-app: sintaxe, migração, exclusão e cenários válidos. ${ids.length} IDs e ${arquivos.length} caminhos offline inspecionados`);
