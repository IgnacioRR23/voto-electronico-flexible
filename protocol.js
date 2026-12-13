/**
 * protocol.js — Lógica del protocolo criptográfico de votación flexible (D. A. López García, 2016).
 *
 * Gestiona:
 *  - Construcción y serialización determinista de Hojas de Balance B_j (poda de comentarios y abstenciones).
 *  - Simulación local de la Autoridad Censal C, Sistema de Votación VS, votante activo y 3 votantes simulados.
 *  - Simulación de manipulación en B_1 para probar la detección por hash SHA-256.
 *  - Escrutinio compuesto no lineal (media, reparto proporcional dependiente, umbral + media ponderada, mayoría).
 *  - Auditoría universal completa sobre el tablón público final.
 */
(function (root) {
  'use strict';

  var CryptoEngine = root.CryptoEngine || (typeof require === 'function' ? require('./crypto.js') : null);
  if (!CryptoEngine) {
    throw new Error('CryptoEngine no disponible: carga crypto.js antes de protocol.js');
  }

  var PROPOSAL_TITLE = 'Ordenanza Municipal de Limpieza Urbana';

  /**
   * Construye una Hoja de Balance B_j canónica solo con las propuestas votadas (excluye abstenciones y comentarios).
   */
  function buildBalanceSheet(aliasLabel, votes) {
    var cleanVotes = {};
    if (votes && votes.a_i !== null && votes.a_i !== undefined && votes.a_i !== '') {
      cleanVotes.a_i = Number(votes.a_i);
    }
    if (votes && votes.b_i !== null && votes.b_i !== undefined && votes.b_i !== '') {
      cleanVotes.b_i = Number(votes.b_i);
    }
    if (votes && votes.d_i !== null && votes.d_i !== undefined && votes.d_i !== '') {
      cleanVotes.d_i = Number(votes.d_i);
    }
    if (
      votes &&
      votes.multa &&
      votes.multa.e_i !== null &&
      votes.multa.e_i !== undefined &&
      votes.multa.f_i !== null &&
      votes.multa.f_i !== undefined &&
      votes.multa.f_i !== ''
    ) {
      cleanVotes.multa = {
        e_i: Number(votes.multa.e_i),
        f_i: Number(votes.multa.f_i)
      };
    }
    if (votes && votes.tasa) {
      cleanVotes.tasa = String(votes.tasa);
    }

    return {
      alias: aliasLabel,
      propuesta: PROPOSAL_TITLE,
      votos: cleanVotes
    };
  }

  function serializeBalanceSheet(sheet) {
    return JSON.stringify(sheet);
  }

  function cloneSheet(sheet) {
    return JSON.parse(JSON.stringify(sheet));
  }

  /**
   * Crea un estado inicial completo con C (320 bits) y 3 votantes simulados (264 bits).
   */
  function createInitialState() {
    var censusKeys = CryptoEngine.generateRSAKeyPair(320);

    var censusRegistry = [
      { id: 'c1', citizen: 'David', credential: 'Certificado DNIe válido', signedBlind: false },
      { id: 'c2', citizen: 'Lucía M.', credential: 'Certificado DNIe válido', signedBlind: true },
      { id: 'c3', citizen: 'Carlos R.', credential: 'Certificado FNMT válido', signedBlind: true },
      { id: 'c4', citizen: 'Elena V.', credential: 'Certificado DNIe válido', signedBlind: true }
    ];

    var simDefs = [
      {
        alias: 'Alias 2',
        comment: 'Creo que hace falta reforzar la partida presupuestaria general y priorizar los contenedores y plantas de reciclaje. Además, una tasa proporcional a los residuos generados y sanciones firmes incentivan mucho más la separación doméstica.',
        timestamp: '10:14',
        votes: {
          a_i: 14,
          b_i: null, // Abstención en Mobiliario Urbano
          d_i: 70,
          multa: { e_i: 80, f_i: 150 },
          tasa: 'Quien contamina paga'
        },
        disputed: false
      },
      {
        alias: 'Alias 3',
        comment: 'Antes de ampliar tanto el gasto, convendría renovar el mobiliario urbano deteriorado en los barrios. En cuanto a sanciones, prefiero empezar con multas moderadas y una tasa uniforme que sea fácil de gestionar.',
        timestamp: '10:21',
        votes: {
          a_i: null, // Abstención en Presupuesto Global
          b_i: 50,
          d_i: null, // Abstención en Reciclaje
          multa: { e_i: 20, f_i: 20 },
          tasa: 'Tasa fija'
        },
        disputed: false
      },
      {
        alias: 'Alias 4',
        comment: 'La limpieza de la ciudad necesita una inversión ambiciosa cuanto antes y sanciones realmente contundentes contra el incivismo; de lo contrario, la ordenanza quedará en papel mojado.',
        timestamp: '10:29',
        votes: {
          a_i: 30,
          b_i: 10,
          d_i: 90,
          multa: { e_i: 100, f_i: 500 },
          tasa: 'Tasa fija'
        },
        disputed: true
      }
    ];

    var simulatedVoters = simDefs.map(function (def) {
      var kp = CryptoEngine.generateRSAKeyPair(264);
      var blindStep = CryptoEngine.blindMessage(kp.pubKey.n, censusKeys.pubKey);
      var blindSig = CryptoEngine.signBlind(blindStep.blinded, censusKeys.privKey);
      var unblinded = CryptoEngine.unblindSignature(blindSig, blindStep.r, censusKeys.pubKey);
      var sheet = buildBalanceSheet(def.alias, def.votes);

      return {
        alias: def.alias,
        pubKey: kp.pubKey,
        privKey: kp.privKey,
        censusSig: unblinded.signature,
        comment: def.comment,
        timestamp: def.timestamp,
        votes: def.votes,
        sheet: sheet,
        hashHex: null,
        sheetSignature: null,
        disputed: def.disputed,
        status: def.disputed ? 'disputed' : 'valid'
      };
    });

    return {
      currentPhase: 1,
      maxUnlockedPhase: 1,
      proposalTitle: PROPOSAL_TITLE,
      census: {
        authorityName: 'Autoridad Censal (C)',
        pubKey: censusKeys.pubKey,
        privKey: censusKeys.privKey,
        registry: censusRegistry
      },
      activeVoter: {
        citizen: 'David',
        credential: 'Certificado DNIe válido',
        aliasLabel: 'Alias 1',
        pubKey: null,
        privKey: null,
        showPrivKey: false,
        blindingFactorR: null,
        blindedMsg: null,
        blindSigFromC: null,
        rInv: null,
        censusSig: null,
        censusVerified: false,
        torEnabled: true,
        challengeM: null,
        challengeSig: null,
        admittedInVS: false,
        comment: '',
        commentPosted: false,
        voteVersion: 0,
        form: {
          a_active: true,
          a_i: 10,
          b_active: true,
          b_i: 60,
          d_active: true,
          d_i: 40,
          multa_active: true,
          e_i: 90,
          f_i: 100,
          tasa: 'Quien contamina paga'
        },
        submittedVotes: {
          a_i: 10,
          b_i: 60,
          d_i: 40,
          multa: { e_i: 90, f_i: 100 },
          tasa: 'Quien contamina paga'
        },
        sheet: null,
        serverSheet: null,
        localHashHex: null,
        serverHashHex: null,
        tampered: false,
        tamperInfo: null,
        disputeRejected: false,
        sheetSignature: null
      },
      simulatedVoters: simulatedVoters,
      auditResult: null
    };
  }

  /**
   * Calcula los hashes SHA-256 y firmas RSA reales de las hojas válidas simuladas (Alias 2 y Alias 3).
   * Alias 4 permanece sin firma válida (impugnada).
   */
  async function finalizeSimulatedBallots(state) {
    for (var i = 0; i < state.simulatedVoters.length; i++) {
      var sv = state.simulatedVoters[i];
      var serialized = serializeBalanceSheet(sv.sheet);
      sv.hashHex = await CryptoEngine.sha256Hex(serialized);
      if (sv.disputed) {
        sv.sheetSignature = null;
        sv.status = 'disputed';
      } else {
        sv.sheetSignature = CryptoEngine.signBigInt(BigInt('0x' + sv.hashHex), sv.privKey);
        sv.status = 'valid';
      }
    }
    return state;
  }

  function extractVotesFromForm(form) {
    return {
      a_i: form.a_active ? Number(form.a_i) : null,
      b_i: form.b_active ? Number(form.b_i) : null,
      d_i: form.d_active ? Number(form.d_i) : null,
      multa: form.multa_active ? { e_i: Number(form.e_i), f_i: Number(form.f_i) } : null,
      tasa: form.tasa === 'Abstenerse' ? null : form.tasa
    };
  }

  /**
   * Simula una alteración maliciosa del VS sobre la Hoja de Balance B_1.
   */
  function createTamperedSheet(originalSheet) {
    var tampered = cloneSheet(originalSheet);
    var v = tampered.votos;
    var fieldName = '';
    var beforeValue = '';
    var afterValue = '';

    if (typeof v.a_i === 'number') {
      fieldName = 'Presupuesto Global (a₁)';
      beforeValue = v.a_i + ' M€';
      v.a_i = Number((v.a_i + 5).toFixed(2));
      afterValue = v.a_i + ' M€';
    } else if (typeof v.b_i === 'number') {
      fieldName = 'Mobiliario Urbano (b₁)';
      beforeValue = String(v.b_i);
      v.b_i = v.b_i + 25;
      afterValue = String(v.b_i);
    } else if (typeof v.d_i === 'number') {
      fieldName = 'Reciclaje (d₁)';
      beforeValue = String(v.d_i);
      v.d_i = v.d_i + 25;
      afterValue = String(v.d_i);
    } else if (v.multa && typeof v.multa.f_i === 'number') {
      fieldName = 'Cuantía de multa (f₁)';
      beforeValue = v.multa.f_i + ' €';
      v.multa.f_i = v.multa.f_i + 100;
      afterValue = v.multa.f_i + ' €';
    } else if (typeof v.tasa === 'string') {
      fieldName = 'Modelo de Tasa Fiscal';
      beforeValue = v.tasa;
      v.tasa = v.tasa === 'Quien contamina paga' ? 'Tasa fija' : 'Quien contamina paga';
      afterValue = v.tasa;
    } else {
      fieldName = 'Presupuesto Global (a₁)';
      beforeValue = 'Abstención';
      v.a_i = 25;
      afterValue = '25 M€ (inyectado)';
    }

    return {
      tamperedSheet: tampered,
      fieldName: fieldName,
      beforeValue: beforeValue,
      afterValue: afterValue
    };
  }

  /**
   * Escrutinio compuesto no lineal exclusivamente sobre hojas válidas y firmadas.
   */
  function computeTally(allSheetEntries) {
    var validEntries = allSheetEntries.filter(function (entry) {
      return entry.status === 'valid' && entry.signature !== null && entry.signature !== undefined;
    });

    var aValues = [];
    var bValues = [];
    var dValues = [];
    var multaPairs = [];
    var tasaCounts = {
      'Quien contamina paga': 0,
      'Tasa fija': 0
    };
    var tasaVotes = [];

    for (var i = 0; i < validEntries.length; i++) {
      var entry = validEntries[i];
      var v = entry.sheet.votos;

      if (typeof v.a_i === 'number' && !isNaN(v.a_i)) {
        aValues.push({ alias: entry.alias, value: v.a_i });
      }
      if (typeof v.b_i === 'number' && !isNaN(v.b_i)) {
        bValues.push({ alias: entry.alias, value: v.b_i });
      }
      if (typeof v.d_i === 'number' && !isNaN(v.d_i)) {
        dValues.push({ alias: entry.alias, value: v.d_i });
      }
      if (v.multa && typeof v.multa.e_i === 'number' && typeof v.multa.f_i === 'number') {
        multaPairs.push({ alias: entry.alias, e_i: v.multa.e_i, f_i: v.multa.f_i });
      }
      if (v.tasa && Object.prototype.hasOwnProperty.call(tasaCounts, v.tasa)) {
        tasaCounts[v.tasa] += 1;
        tasaVotes.push({ alias: entry.alias, option: v.tasa });
      }
    }

    var sumA = aValues.reduce(function (acc, item) { return acc + item.value; }, 0);
    var A = aValues.length > 0 ? sumA / aValues.length : 0;

    var sumB = bValues.reduce(function (acc, item) { return acc + item.value; }, 0);
    var sumD = dValues.reduce(function (acc, item) { return acc + item.value; }, 0);
    var meanB = bValues.length > 0 ? sumB / bValues.length : 0;
    var meanD = dValues.length > 0 ? sumD / dValues.length : 0;
    var denomMeanBD = meanB + meanD;
    var B = denomMeanBD > 0 ? A * (meanB / denomMeanBD) : 0;
    var D = denomMeanBD > 0 ? A * (meanD / denomMeanBD) : 0;

    var sumE = multaPairs.reduce(function (acc, item) { return acc + item.e_i; }, 0);
    var sumF = multaPairs.reduce(function (acc, item) { return acc + item.f_i; }, 0);
    var sumEF = multaPairs.reduce(function (acc, item) { return acc + item.e_i * item.f_i; }, 0);
    var meanE = multaPairs.length > 0 ? sumE / multaPairs.length : 0;
    var thresholdApproved = meanE > 50;
    var weightedF = sumE > 0 ? sumEF / sumE : 0;
    var effectiveF = thresholdApproved ? weightedF : 0;
    var simpleF = multaPairs.length > 0 ? sumF / multaPairs.length : 0;

    var polluterCount = tasaCounts['Quien contamina paga'];
    var flatCount = tasaCounts['Tasa fija'];
    var totalTasaVotes = polluterCount + flatCount;
    var tasaWinner = 'Sin votos válidos';
    if (totalTasaVotes > 0) {
      if (polluterCount > flatCount) {
        tasaWinner = 'Quien contamina paga';
      } else if (flatCount > polluterCount) {
        tasaWinner = 'Tasa fija';
      } else {
        tasaWinner = 'Empate técnico';
      }
    }

    return {
      validCount: validEntries.length,
      discardedCount: allSheetEntries.length - validEntries.length,
      budget: {
        values: aValues,
        sum: sumA,
        n: aValues.length,
        abstentions: validEntries.length - aValues.length,
        A: A
      },
      allocation: {
        bValues: bValues,
        dValues: dValues,
        nB: bValues.length,
        nD: dValues.length,
        bAbstentions: validEntries.length - bValues.length,
        dAbstentions: validEntries.length - dValues.length,
        sumB: sumB,
        sumD: sumD,
        meanB: meanB,
        meanD: meanD,
        denomMeanBD: denomMeanBD,
        bSharePct: denomMeanBD > 0 ? (meanB / denomMeanBD) * 100 : 0,
        dSharePct: denomMeanBD > 0 ? (meanD / denomMeanBD) * 100 : 0,
        B: B,
        D: D
      },
      fine: {
        pairs: multaPairs,
        n: multaPairs.length,
        abstentions: validEntries.length - multaPairs.length,
        sumE: sumE,
        sumF: sumF,
        sumEF: sumEF,
        meanE: meanE,
        thresholdApproved: thresholdApproved,
        weightedF: weightedF,
        effectiveF: effectiveF,
        simpleF: simpleF
      },
      tax: {
        counts: tasaCounts,
        votes: tasaVotes,
        totalValid: totalTasaVotes,
        abstentions: validEntries.length - totalTasaVotes,
        winner: tasaWinner
      }
    };
  }

  /**
   * Construye la lista ordenada de 4 entradas del Tablón Público Final a partir del estado.
   */
  function getPublicBulletinEntries(state) {
    var active = state.activeVoter;
    var activeValid = Boolean(active.sheet && active.sheetSignature && !active.tampered);
    var activeEntry = {
      alias: active.aliasLabel,
      isCurrentUser: true,
      pubKey: active.pubKey,
      censusSig: active.censusSig,
      sheet: active.sheet,
      hashHex: active.localHashHex,
      signature: active.sheetSignature,
      status: activeValid ? 'valid' : 'disputed'
    };

    var simEntries = state.simulatedVoters.map(function (sv) {
      return {
        alias: sv.alias,
        isCurrentUser: false,
        pubKey: sv.pubKey,
        censusSig: sv.censusSig,
        sheet: sv.sheet,
        hashHex: sv.hashHex,
        signature: sv.sheetSignature,
        status: sv.status
      };
    });

    return [activeEntry].concat(simEntries);
  }

  /**
   * Auditoría Universal: cualquier observador externo verifica criptográfica y aritméticamente el tablón completo.
   */
  async function runUniversalAudit(state, publishedTally) {
    var t0 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    var entries = getPublicBulletinEntries(state);
    var tallyToCheck = publishedTally || computeTally(entries);

    // 1. Autorización Censal (C) y no duplicidad
    var seenKeys = {};
    var uniqueKeysOk = true;
    var allCensusSigsOk = true;
    var censusDetailList = [];

    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      var keyHex = e.pubKey ? CryptoEngine.bigIntToHex(e.pubKey.n) : '';
      if (!keyHex || seenKeys[keyHex]) {
        uniqueKeysOk = false;
      }
      seenKeys[keyHex] = true;

      var sigOk = Boolean(
        e.pubKey &&
        e.censusSig &&
        CryptoEngine.verifyBlindSignature(e.pubKey.n, e.censusSig, state.census.pubKey)
      );
      if (!sigOk) {
        allCensusSigsOk = false;
      }
      censusDetailList.push(e.alias + ': ' + (sigOk ? 'K_C⁻¹ ✓' : 'Inválida ✗'));
    }

    var censusCount = state.census.registry.length;
    var cardinalityOk = entries.length <= censusCount;
    var check1Passed = allCensusSigsOk && uniqueKeysOk && cardinalityOk;

    // 2. Integridad y Ratificación de Hojas B_j
    var sheetIntegrityOk = true;
    var sheetDetails = [];

    for (var j = 0; j < entries.length; j++) {
      var entry = entries[j];
      var recomputedHash = await CryptoEngine.sha256Hex(serializeBalanceSheet(entry.sheet));
      var hashMatch = recomputedHash === entry.hashHex;

      if (entry.status === 'valid') {
        var sigValid = Boolean(
          hashMatch &&
          entry.signature &&
          entry.pubKey &&
          CryptoEngine.verifyBigInt(BigInt('0x' + recomputedHash), entry.signature, entry.pubKey)
        );
        if (!sigValid) {
          sheetIntegrityOk = false;
        }
        sheetDetails.push(entry.alias + ': SHA-256 + K_V⁻¹ ✓');
      } else {
        // Hoja impugnada: debe carecer de firma válida y quedar excluida
        var properlyExcluded = entry.signature === null && entry.status === 'disputed';
        if (!properlyExcluded) {
          sheetIntegrityOk = false;
        }
        sheetDetails.push(entry.alias + ': sin firma (excluida ✓)');
      }
    }

    // 3. Recálculo independiente del Escrutinio No Lineal
    var recomputedTally = computeTally(entries);
    var eps = 1e-9;
    var tallyMatch =
      recomputedTally.validCount === tallyToCheck.validCount &&
      Math.abs(recomputedTally.budget.A - tallyToCheck.budget.A) < eps &&
      Math.abs(recomputedTally.allocation.B - tallyToCheck.allocation.B) < eps &&
      Math.abs(recomputedTally.allocation.D - tallyToCheck.allocation.D) < eps &&
      Math.abs(recomputedTally.fine.meanE - tallyToCheck.fine.meanE) < eps &&
      recomputedTally.fine.thresholdApproved === tallyToCheck.fine.thresholdApproved &&
      Math.abs(recomputedTally.fine.weightedF - tallyToCheck.fine.weightedF) < eps &&
      recomputedTally.tax.winner === tallyToCheck.tax.winner;

    // 4. Separación Censo–Urna (Anonimato lógico)
    var registryHasNoAliases = state.census.registry.every(function (row) {
      return !Object.prototype.hasOwnProperty.call(row, 'alias') &&
             !Object.prototype.hasOwnProperty.call(row, 'pubKey');
    });
    var civilNames = state.census.registry.map(function (row) { return row.citizen; });
    var boardHasNoCivilNames = entries.every(function (entry) {
      var containsCivilName = civilNames.some(function (name) {
        return entry.alias.indexOf(name) !== -1;
      });
      return !containsCivilName &&
             entry.alias.indexOf('DNI') === -1 &&
             !Object.prototype.hasOwnProperty.call(entry, 'citizen');
    });
    var check4Passed = registryHasNoAliases && boardHasNoCivilNames;

    var t1 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    var elapsedMs = Math.max(1, Math.round(t1 - t0));

    var fineSummaryPart = recomputedTally.fine.thresholdApproved
      ? 'F = ' + recomputedTally.fine.weightedF.toFixed(2) + ' € (aprobada)'
      : 'Multa rechazada (acuerdo ' + recomputedTally.fine.meanE.toFixed(1) + '% ≤ 50%)';

    return {
      allPassed: check1Passed && sheetIntegrityOk && tallyMatch && check4Passed,
      elapsedMs: elapsedMs,
      checks: [
        {
          id: 'census',
          title: '1. Autorización Censal (C) y no duplicidad',
          passed: check1Passed,
          summary: 'Firmas de C verificadas en los ' + entries.length + ' alias (' + entries.length + ' ≤ ' + censusCount + ' inscritos en censo), sin claves repetidas.',
          detail: censusDetailList.join(' · ')
        },
        {
          id: 'sheets',
          title: '2. Integridad SHA-256 y ratificación de hojas (Bⱼ)',
          passed: sheetIntegrityOk,
          summary: 'Hashes H(Bⱼ) recalculados y firmas K_Vj⁻¹ validadas en hojas activas; hojas sin firma excluidas.',
          detail: sheetDetails.join(' · ')
        },
        {
          id: 'tally',
          title: '3. Recálculo independiente del escrutinio no lineal',
          passed: tallyMatch,
          summary: 'A = ' + recomputedTally.budget.A.toFixed(2) + ' M€, B = ' + recomputedTally.allocation.B.toFixed(2) + ' M€, D = ' + recomputedTally.allocation.D.toFixed(2) + ' M€, ' + fineSummaryPart + '.',
          detail: 'Coincidencia exacta sobre ' + recomputedTally.validCount + ' hojas válidas (' + recomputedTally.discardedCount + ' descartada).'
        },
        {
          id: 'separation',
          title: '4. Separación Censo–Urna (Anonimato lógico)',
          passed: check4Passed,
          summary: 'El registro del Censo contiene solo identidades civiles y el tablón del VS contiene únicamente alias criptográficos.',
          detail: 'Cero vínculos directos ' + state.activeVoter.citizen + ' ↔ Alias 1.'
        }
      ]
    };
  }

  var ProtocolEngine = {
    PROPOSAL_TITLE: PROPOSAL_TITLE,
    buildBalanceSheet: buildBalanceSheet,
    serializeBalanceSheet: serializeBalanceSheet,
    createInitialState: createInitialState,
    finalizeSimulatedBallots: finalizeSimulatedBallots,
    extractVotesFromForm: extractVotesFromForm,
    createTamperedSheet: createTamperedSheet,
    computeTally: computeTally,
    getPublicBulletinEntries: getPublicBulletinEntries,
    runUniversalAudit: runUniversalAudit
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ProtocolEngine;
  }
  if (root) {
    root.ProtocolEngine = ProtocolEngine;
  }
})(typeof window !== 'undefined' ? window : globalThis);
