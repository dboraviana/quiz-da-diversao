(function (global) {
  'use strict';

  const JANELAS_RECENTES = [10, 20, 50];
  const BAND_WIDTH = 10;
  const LIMITE_PONTUACAO = 12;

  function media(valores) {
    return valores.length
      ? valores.reduce((total, valor) => total + valor, 0) / valores.length
      : 0;
  }

  function desvioPadrao(valores, valorMedio) {
    if (!valores.length) return 0;
    const variancia = media(valores.map(valor => (valor - valorMedio) ** 2));
    return Math.sqrt(variancia);
  }

  function normalizarPelaMedia(valores) {
    const valorMedio = media(valores);
    return valores.map(valor => valorMedio > 0 ? valor / valorMedio : 1);
  }

  function chavePar(a, b) {
    return a < b ? `${a},${b}` : `${b},${a}`;
  }

  function dataFutura(data) {
    if (typeof data !== 'string') return false;
    const dataISO = data.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dataISO)) return false;

    const hoje = new Date();
    const hojeISO = [
      hoje.getFullYear(),
      String(hoje.getMonth() + 1).padStart(2, '0'),
      String(hoje.getDate()).padStart(2, '0')
    ].join('-');
    return dataISO > hojeISO;
  }

  function analisar(sorteios, maximo) {
    const concursos = sorteios.filter(Array.isArray);
    const frequencia = new Array(maximo + 1).fill(0);
    const atraso = new Array(maximo + 1).fill(concursos.length);
    const pares = new Map();
    const frequenciasRecentes = Object.fromEntries(
      JANELAS_RECENTES.map(janela => [janela, new Array(maximo + 1).fill(0)])
    );
    const bandas = Math.ceil(maximo / BAND_WIDTH);
    const distribuicaoBandas = Array.from({ length: bandas }, () => []);
    const paresImpares = [];
    const baixosAltos = [];
    const somas = [];
    const consecutivos = [];
    const repeticoesSequenciais = [];

    concursos.forEach((sorteio, indice) => {
      const dezenas = [...new Set(sorteio.filter(numero =>
        Number.isInteger(numero) && numero >= 1 && numero <= maximo
      ))].sort((a, b) => a - b);

      dezenas.forEach(numero => {
        frequencia[numero]++;
        if (atraso[numero] === concursos.length) atraso[numero] = indice;
        JANELAS_RECENTES.forEach(janela => {
          if (indice < janela) frequenciasRecentes[janela][numero]++;
        });
      });

      for (let i = 0; i < dezenas.length; i++) {
        for (let j = i + 1; j < dezenas.length; j++) {
          const chave = chavePar(dezenas[i], dezenas[j]);
          pares.set(chave, (pares.get(chave) || 0) + 1);
        }
      }

      if (dezenas.length) {
        paresImpares.push(dezenas.filter(numero => numero % 2 !== 0).length);
        baixosAltos.push(dezenas.filter(numero => numero <= maximo / 2).length);
        somas.push(dezenas.reduce((total, numero) => total + numero, 0));
        let sequencias = 0;
        for (let i = 1; i < dezenas.length; i++) {
          if (dezenas[i] === dezenas[i - 1] + 1) sequencias++;
        }
        consecutivos.push(sequencias);
        const contagemBandas = new Array(bandas).fill(0);
        dezenas.forEach(numero => {
          contagemBandas[Math.floor((numero - 1) / BAND_WIDTH)]++;
        });
        contagemBandas.forEach((contagem, indiceBanda) => {
          distribuicaoBandas[indiceBanda].push(contagem);
        });
      }

      if (indice > 0) {
        const anteriores = new Set(concursos[indice - 1]);
        repeticoesSequenciais.push(dezenas.filter(numero => anteriores.has(numero)).length);
      }
    });

    const paresPorDezena = new Array(maximo + 1).fill(0);
    for (let numero = 1; numero <= maximo; numero++) {
      let participacao = 0;
      for (let outro = 1; outro <= maximo; outro++) {
        if (outro !== numero) {
          participacao += (pares.get(chavePar(numero, outro)) || 0) /
            Math.max(1, frequencia[numero]);
        }
      }
      paresPorDezena[numero] = participacao / Math.max(1, maximo - 1);
    }

    const recentePorDezena = Array.from({ length: maximo + 1 }, (_, numero) => {
      if (numero === 0) return 0;
      const taxas = JANELAS_RECENTES.map(janela => {
        const tamanho = Math.min(janela, concursos.length);
        return tamanho
          ? frequenciasRecentes[janela][numero] / tamanho
          : 0;
      });
      return media(taxas);
    });

    const features = {
      historico: normalizarPelaMedia(frequencia.slice(1)),
      recente: normalizarPelaMedia(recentePorDezena.slice(1)),
      atraso: normalizarPelaMedia(atraso.slice(1)),
      pares: normalizarPelaMedia(paresPorDezena.slice(1))
    };
    const sorteioMaisRecente = concursos[0]
      ? [...new Set(concursos[0].filter(numero =>
        Number.isInteger(numero) && numero >= 1 && numero <= maximo
      ))]
      : [];

    const bandasStats = distribuicaoBandas.map(valores => {
      const valorMedio = media(valores);
      return {
        media: valorMedio,
        desvio: desvioPadrao(valores, valorMedio)
      };
    });
    const estatisticasComposicao = valores => {
      const valorMedio = media(valores);
      return { media: valorMedio, desvio: desvioPadrao(valores, valorMedio) };
    };

    return {
      maximo,
      frequencia,
      frequenciasRecentes,
      atraso,
      pares,
      features,
      taxaMediaPares: media(paresPorDezena),
      sorteioMaisRecente,
      composicao: {
        impares: estatisticasComposicao(paresImpares),
        baixos: estatisticasComposicao(baixosAltos),
        soma: estatisticasComposicao(somas),
        consecutivos: estatisticasComposicao(consecutivos),
        repeticoes: estatisticasComposicao(repeticoesSequenciais),
        bandas: bandasStats,
        bandasCount: bandas
      }
    };
  }

  function pontuarDezena(numero, escolhidas, estatisticas, pesos) {
    const features = estatisticas.features;
    const totalPesos = Object.values(pesos).reduce((total, peso) => total + peso, 0);
    if (totalPesos <= 0) return 1;

    let pontuacao = 0;
    Object.keys(pesos).forEach(criterio => {
      const peso = pesos[criterio] / totalPesos;
      const feature = features[criterio][numero - 1];
      let valor = Number.isFinite(feature) ? feature : 1;

      if (criterio === 'pares' && escolhidas.length) {
        const taxas = escolhidas.map(outro =>
          (estatisticas.pares.get(chavePar(numero, outro)) || 0) /
          Math.max(1, estatisticas.frequencia[outro])
        );
        const taxaMediaGeral = estatisticas.taxaMediaPares;
        const taxaCondicional = media(taxas);
        valor = taxaMediaGeral > 0 ? taxaCondicional / taxaMediaGeral : 1;
      }

      pontuacao += peso * (valor - 1);
    });

    return Math.exp(Math.max(-3, Math.min(3, pontuacao)));
  }

  function sortearPonderado(pool, pesos) {
    const pesoTotal = pool.reduce((total, numero) => total + pesos[numero], 0);
    let sorteio = Math.random() * pesoTotal;
    for (let indice = 0; indice < pool.length; indice++) {
      sorteio -= pesos[pool[indice]];
      if (sorteio < 0 || indice === pool.length - 1) return pool[indice];
    }
    return pool[pool.length - 1];
  }

  function sortearGrupo(estatisticas, quantidade, pesos, usos) {
    const disponiveis = Array.from(
      { length: estatisticas.maximo },
      (_, indice) => indice + 1
    );
    const escolhidas = [];

    while (escolhidas.length < quantidade) {
      const pesosDezenas = new Array(estatisticas.maximo + 1).fill(1);
      disponiveis.forEach(numero => {
        const ajusteCobertura = 1 / (1 + (usos[numero] || 0) * 0.55);
        pesosDezenas[numero] =
          pontuarDezena(numero, escolhidas, estatisticas, pesos) * ajusteCobertura;
      });
      const escolhida = sortearPonderado(disponiveis, pesosDezenas);
      escolhidas.push(escolhida);
      disponiveis.splice(disponiveis.indexOf(escolhida), 1);
    }

    return escolhidas.sort((a, b) => a - b);
  }

  function penalidadeDesvio(valor, estatistica, desvioMinimo) {
    const escala = Math.max(desvioMinimo, estatistica.desvio);
    const distancia = (valor - estatistica.media) / escala;
    return -Math.min(9, distancia * distancia);
  }

  function pontuarComposicao(dezenas, estatisticas) {
    const composicao = estatisticas.composicao;
    const impares = dezenas.filter(numero => numero % 2 !== 0).length;
    const baixos = dezenas.filter(numero => numero <= estatisticas.maximo / 2).length;
    const soma = dezenas.reduce((total, numero) => total + numero, 0);
    let consecutivos = 0;
    for (let indice = 1; indice < dezenas.length; indice++) {
      if (dezenas[indice] === dezenas[indice - 1] + 1) consecutivos++;
    }

    let pontuacao =
      0.16 * penalidadeDesvio(impares, composicao.impares, 0.75) +
      0.16 * penalidadeDesvio(baixos, composicao.baixos, 0.75) +
      0.07 * penalidadeDesvio(soma, composicao.soma, Math.sqrt(estatisticas.maximo)) +
      0.09 * penalidadeDesvio(consecutivos, composicao.consecutivos, 0.8);

    const bandas = new Array(composicao.bandasCount).fill(0);
    dezenas.forEach(numero => {
      bandas[Math.floor((numero - 1) / BAND_WIDTH)]++;
    });
    const desvioBandas = bandas.reduce((total, quantidade, indice) =>
      total + penalidadeDesvio(quantidade, composicao.bandas[indice], 0.8), 0
    );
    pontuacao += 0.25 * desvioBandas / Math.max(1, composicao.bandasCount);

    const repetidasRecentemente = dezenas.filter(numero =>
      estatisticas.sorteioMaisRecente.includes(numero)
    ).length;
    pontuacao += 0.08 * penalidadeDesvio(
      repetidasRecentemente,
      composicao.repeticoes,
      0.8
    );
    return pontuacao;
  }

  function pontuarDiversidade(jogo, anteriores, grupos) {
    let pontuacao = 0;
    anteriores.forEach(anterior => {
      grupos.forEach(grupo => {
        const atuais = jogo[grupo.chave];
        const anterioresDoGrupo = new Set(anterior[grupo.chave]);
        const repetidas = atuais.filter(numero => anterioresDoGrupo.has(numero)).length;
        const sobreposicaoDesejada = grupo.quantidade <= 2 ? 0 : 2;
        pontuacao -= 0.6 * Math.max(0, repetidas - sobreposicaoDesejada) ** 2;
      });
    });
    return pontuacao;
  }

  function chaveJogo(jogo, grupos) {
    return grupos.map(grupo => jogo[grupo.chave].join(',')).join('|');
  }

  function escolherCandidato(candidatos) {
    const maiorPontuacao = Math.max(...candidatos.map(item => item.pontuacao));
    const pesosCandidatos = candidatos.map(item =>
      Math.exp(Math.max(-LIMITE_PONTUACAO, Math.min(2, item.pontuacao - maiorPontuacao)))
    );
    let sorteio = Math.random() * pesosCandidatos.reduce((total, peso) => total + peso, 0);
    for (let indice = 0; indice < candidatos.length; indice++) {
      sorteio -= pesosCandidatos[indice];
      if (sorteio < 0 || indice === candidatos.length - 1) return candidatos[indice].jogo;
    }
    return candidatos[candidatos.length - 1].jogo;
  }

  function gerarJogos(quantidade, grupos, pesos) {
    const jogos = [];
    const chavesUsadas = new Set();
    const usos = Object.fromEntries(grupos.map(grupo => [
      grupo.chave,
      new Array(grupo.estatisticas.maximo + 1).fill(0)
    ]));

    while (jogos.length < quantidade) {
      const candidatos = new Map();
      for (let tentativa = 0; tentativa < 96; tentativa++) {
        const jogo = {};
        grupos.forEach(grupo => {
          jogo[grupo.chave] = sortearGrupo(
            grupo.estatisticas,
            grupo.quantidade,
            pesos,
            usos[grupo.chave]
          );
        });
        const chave = chaveJogo(jogo, grupos);
        if (chavesUsadas.has(chave)) continue;

        let pontuacao = grupos.reduce((total, grupo) =>
          total + (grupo.equilibrar === false
            ? 0
            : pontuarComposicao(jogo[grupo.chave], grupo.estatisticas)), 0
        );
        pontuacao += pontuarDiversidade(jogo, jogos, grupos);
        candidatos.set(chave, { jogo, pontuacao });
      }

      if (!candidatos.size) {
        grupos.forEach(grupo => {
          jogoAlternativo:
          for (let tentativa = 0; tentativa < 10000; tentativa++) {
            const alternativa = sortearGrupo(
              grupo.estatisticas,
              grupo.quantidade,
              pesos,
              usos[grupo.chave]
            );
            const jogo = Object.fromEntries(grupos.map(item => [
              item.chave,
              item === grupo
                ? alternativa
                : sortearGrupo(item.estatisticas, item.quantidade, pesos, usos[item.chave])
            ]));
            const chave = chaveJogo(jogo, grupos);
            if (!chavesUsadas.has(chave)) {
              candidatos.set(chave, { jogo, pontuacao: 0 });
              break jogoAlternativo;
            }
          }
        });
      }

      if (!candidatos.size) {
        throw new Error('Não foi possível gerar uma combinação inédita para este lote.');
      }

      const escolhido = escolherCandidato([...candidatos.values()]);
      jogos.push(escolhido);
      chavesUsadas.add(chaveJogo(escolhido, grupos));
      grupos.forEach(grupo => {
        escolhido[grupo.chave].forEach(numero => usos[grupo.chave][numero]++);
      });
    }

    return jogos;
  }

  global.LoteriaEstatisticas = { analisar, dataFutura, gerarJogos };
})(window);
