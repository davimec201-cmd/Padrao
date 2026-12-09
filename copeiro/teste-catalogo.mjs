// Run with: node copeiro/teste-catalogo.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const catalog = JSON.parse(readFileSync(new URL('./residencia-catalogo.json', import.meta.url), 'utf8'));
const normalize = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const populated = (s) => typeof s === 'string' && !!s.trim();
const yearSet = new Set(catalog.scope.years);
assert.equal(catalog.schema_version, 1);
assert.match(catalog.revision, /^\d{4}-\d{2}-\d{2}\.\d+$/);
assert.equal(catalog.scope.total_questions, yearSet.size * 20);
const topicIDs = new Set(), aliases = new Map(), caseIDs = new Set(), phases = new Map();
for (const topic of catalog.topics) {
  assert(populated(topic.id) && populated(topic.title));
  assert(!topicIDs.has(topic.id), 'tema duplicado');
  topicIDs.add(topic.id);
  assert(Array.isArray(topic.aliases) && topic.aliases.length);
  for (const name of [topic.title, ...topic.aliases].map(normalize)) {
    assert(name);
    assert(!aliases.has(name) || aliases.get(name) === topic.id, 'apelido ambíguo: ' + name);
    aliases.set(name, topic.id);
  }
  if (topic.frequency !== null) {
    const f = topic.frequency;
    assert.equal(f.denominator, catalog.scope.total_questions);
    assert(Number.isInteger(f.question_count) && f.question_count <= f.denominator);
    assert.equal(f.editions.length, new Set(f.editions).size);
    assert(f.editions.every((y) => yearSet.has(y)));
    assert(f.question_count >= f.editions.length);
    assert(populated(f.detail) && f.references.length && f.references.every(populated));
  }
}
for (const c of catalog.cases) {
  assert(populated(c.id) && !caseIDs.has(c.id));
  caseIDs.add(c.id);
  assert(topicIDs.has(c.topic_id));
  assert(['initial','review'].includes(c.phase));
  const available = phases.get(c.topic_id) || new Set();
  available.add(c.phase);
  phases.set(c.topic_id, available);
  for (const field of ['title','stem','clue','question']) assert(populated(c[field]), c.id + ': ' + field);
  assert(c.choices.length >= 2 && c.choices.every(populated) && new Set(c.choices).size === c.choices.length);
  assert(Number.isInteger(c.answer_index) && c.answer_index >= 0 && c.answer_index < c.choices.length);
  for (const field of ['decision','clue','contrast']) assert(populated(c.feedback[field]), c.id + ': ' + field);
  assert.equal(new URL(c.source_url).protocol, 'https:');
}
for (const [topic, p] of phases) assert(p.has('initial') && p.has('review'), topic + ': precisa de caso e retorno');
console.log(`Catálogo ${catalog.revision}: ${topicIDs.size} temas, ${caseIDs.size} casos, ${phases.size} trilhas. OK.`);
const officialIDs = new Set();
for (const q of (catalog.exam_questions ?? [])) {
  assert(populated(q.id) && !officialIDs.has(q.id), 'questão oficial duplicada');
  officialIDs.add(q.id);
  assert(topicIDs.has(q.topic_id) && yearSet.has(q.year));
  assert(Number.isInteger(q.number) && q.number >= 1 && q.number <= 100);
  assert(/^[ABCD]$/.test(q.answer_key));
  for (const field of ['title','feedback']) assert(populated(q[field]));
  for (const field of ['pdf_url','key_url']) {
    const url = new URL(q[field]);
    assert.equal(url.protocol, 'https:');
    assert.match(url.hash, /^#page=\d+$/);
  }
}
console.log(`${officialIDs.size} questões oficiais referenciadas. OK.`);
