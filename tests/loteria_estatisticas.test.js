const assert = require('node:assert/strict');
const test = require('node:test');

global.window = global;
require('../loteria_estatisticas.js');

const { analisar, dataFutura, gerarJogos } = global.LoteriaEstatisticas;
const pesosNeutros = { historico: 0, recente: 0, atraso: 0, pares: 0 };
const pesosCompletos = { historico: 35, recente: 35, atraso: 15, pares: 15 };

function criarSorteios(maximo, quantidade, total) {
  return Array.from({ length: total }, (_, indice) =>
    Array.from({ length: quantidade }, (_, deslocamento) =>
      ((indice * 7 + deslocamento) % maximo) + 1
    )
  );
}

test('não considera como histórico resultados com data futura', () => {
  assert.equal(dataFutura('2999-01-01'), true);
  assert.equal(dataFutura('1996-03-11'), false);
});

test('analisa frequência histórica, janelas recentes, atraso e pares', () => {
  const sorteios = [
    [1, 2, 3, 4, 5, 6],
    [1, 2, 7, 8, 9, 10],
    ...Array.from({ length: 48 }, () => [11, 12, 13, 14, 15, 16])
  ];
  const estatisticas = analisar(sorteios, 60);

  assert.equal(estatisticas.frequencia[1], 2);
  assert.equal(estatisticas.frequenciasRecentes[10][1], 2);
  assert.equal(estatisticas.frequenciasRecentes[20][1], 2);
  assert.equal(estatisticas.frequenciasRecentes[50][1], 2);
  assert.equal(estatisticas.atraso[1], 0);
  assert.equal(estatisticas.pares.get('1,2'), 2);
  assert.equal(estatisticas.composicao.bandasCount, 6);
  assert.equal(estatisticas.features.historico[19], 0);
  assert.equal(estatisticas.features.recente[19], 0);
});

test('gera jogos Mega-Sena válidos, sem combinações repetidas', () => {
  const estatisticas = analisar(criarSorteios(60, 6, 100), 60);
  const jogos = gerarJogos(10, [{
    chave: 'dezenas',
    quantidade: 6,
    estatisticas
  }], pesosCompletos);

  assert.equal(jogos.length, 10);
  assert.equal(new Set(jogos.map(jogo => jogo.dezenas.join(','))).size, 10);
  jogos.forEach(({ dezenas }) => {
    assert.equal(dezenas.length, 6);
    assert.equal(new Set(dezenas).size, 6);
    assert.ok(dezenas.every(numero => numero >= 1 && numero <= 60));
    assert.deepEqual(dezenas, [...dezenas].sort((a, b) => a - b));
  });
});

test('gera dezenas e trevos distintos para a +Milionária mesmo com pesos zerados', () => {
  const sorteiosDezenas = analisar(criarSorteios(50, 6, 100), 50);
  const sorteiosTrevos = analisar(criarSorteios(6, 2, 100), 6);
  const jogos = gerarJogos(10, [
    { chave: 'dezenas', quantidade: 6, estatisticas: sorteiosDezenas },
    { chave: 'trevos', quantidade: 2, estatisticas: sorteiosTrevos, equilibrar: false }
  ], pesosNeutros);

  assert.equal(jogos.length, 10);
  assert.equal(new Set(jogos.map(jogo => `${jogo.dezenas.join(',')}|${jogo.trevos.join(',')}`)).size, 10);
  jogos.forEach(({ dezenas, trevos }) => {
    assert.equal(dezenas.length, 6);
    assert.equal(new Set(dezenas).size, 6);
    assert.ok(dezenas.every(numero => numero >= 1 && numero <= 50));
    assert.equal(trevos.length, 2);
    assert.equal(new Set(trevos).size, 2);
    assert.ok(trevos.every(numero => numero >= 1 && numero <= 6));
  });
});
