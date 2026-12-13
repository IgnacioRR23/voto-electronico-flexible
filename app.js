/**
 * app.js — Controlador SPA de las 5 fases secuenciales del protocolo de votación flexible.
 */
(function () {
  'use strict';

  var PHASES = [
    { id: 1, label: 'Fase 1', name: 'Registro y Firma Ciega' },
    { id: 2, label: 'Fase 2', name: 'Acceso Anónimo' },
    { id: 3, label: 'Fase 3', name: 'Debate y Votación' },
    { id: 4, label: 'Fase 4', name: 'Hoja B<sub>1</sub> y Firma' },
    { id: 5, label: 'Fase 5', name: 'Escrutinio y Auditoría' }
  ];

  var PHASE_NOTES = {
    1: {
      title: 'Propiedad criptográfica: Desvinculación lógica (Firma Ciega de Chaum)',
      pills: ['Anonimato lógico', 'Autorización censal'],
      text: 'La Autoridad Censal (C) comprueba el certificado DNIe del ciudadano y firma su clave cegada m\' = K<sub>V1</sub> · r<sup>K<sub>C</sub></sup> mod n<sub>C</sub>. Gracias al factor aleatorio secreto r, C autoriza una única credencial sin poder vincular jamás la firma final con la identidad civil de David.'
    },
    2: {
      title: 'Propiedad criptográfica: Prueba de posesión y anonimato físico',
      pills: ['Prueba de posesión', 'Anonimato físico (Tor/VPN)', 'Anti-repetición'],
      text: 'El canal anónimo (Tor / VPN) oculta la dirección IP física ante el Sistema de Votación (VS). Al firmar el reto aleatorio m con su clave privada K<sub>V1</sub><sup>−1</sup>, el votante demuestra posesión legítima del alias autorizado sin revelar su identidad civil y neutralizando ataques de repetición.'
    },
    3: {
      title: 'Propiedad criptográfica: Equidad (Fairness) y flexibilidad expresiva',
      pills: ['Equidad (Fairness)', 'Voto modificable', 'Abstención selectiva'],
      text: 'Durante el debate abierto todos los participantes leen los argumentos, pero los votos ajenos permanecen ocultos hasta el cierre para no condicionar decisiones. Además, cada votante puede actualizar sus propuestas y abstenerse selectivamente antes del cierre.'
    },
    4: {
      title: 'Propiedad criptográfica: Verificabilidad individual y resolución de disputas',
      pills: ['Verificabilidad individual', 'Resolución de disputas', 'Integridad SHA-256'],
      text: 'Tras podar los comentarios de texto, el votante audita su Hoja de Balance B<sub>1</sub> y verifica su huella SHA-256 H(B<sub>1</sub>). Si el servidor alterase un solo número, el hash cambiaría y el votante rechazaría firmar; cualquier hoja no ratificada (como Alias 4) se anula sin afectar al resto.'
    },
    5: {
      title: 'Propiedad criptográfica: Verificabilidad universal y escrutinio no lineal',
      pills: ['Verificabilidad universal', 'Escrutinio compuesto', 'Cero coacción'],
      text: 'Cualquier observador puede verificar matemáticamente el tablón público completo: firmas de autorización censal de C, integridad SHA-256 y firmas K<sub>Vj</sub><sup>−1</sup> sobre cada hoja válida, exclusión de hojas impugnadas y exactitud de las fórmulas compuestas del escrutinio.'
    }
  };

  var state = null;
  var initPromise = null;

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Convierte notación matemática de textos internos de protocolo/auditoría ya escapados a <sub>/<sup>.
   * No usar nunca sobre comentarios introducidos por el usuario.
   */
  function formatMathHtml(escapedText) {
    return String(escapedText)
      .replace(/K_V1⁻¹/g, 'K<sub>V1</sub><sup>−1</sup>')
      .replace(/K_Vj⁻¹/g, 'K<sub>Vj</sub><sup>−1</sup>')
      .replace(/K_V⁻¹/g, 'K<sub>V</sub><sup>−1</sup>')
      .replace(/K_C⁻¹/g, 'K<sub>C</sub><sup>−1</sup>')
      .replace(/K_V1/g, 'K<sub>V1</sub>')
      .replace(/K_Vj/g, 'K<sub>Vj</sub>')
      .replace(/K_C/g, 'K<sub>C</sub>')
      .replace(/Bⱼ/g, 'B<sub>j</sub>')
      .replace(/B₁/g, 'B<sub>1</sub>')
      .replace(/([abdef])₁/g, '$1<sub>1</sub>')
      .replace(/([abdef])ᵢ/g, '$1<sub>i</sub>');
  }

  function pluralize(count, singular, plural) {
    return count + ' ' + (count === 1 ? singular : plural);
  }

  function hexFromBigInt(bi, head, tail) {
    if (typeof bi !== 'bigint') return '—';
    return CryptoEngine.shortHex(CryptoEngine.bigIntToHex(bi), head || 12, tail || 10);
  }

  async function initState() {
    state = ProtocolEngine.createInitialState();
    initPromise = ProtocolEngine.finalizeSimulatedBallots(state);
    await initPromise;
  }

  function goToPhase(phaseId) {
    if (phaseId <= state.maxUnlockedPhase && phaseId >= 1 && phaseId <= 5) {
      state.currentPhase = phaseId;
      render();
    }
  }

  function renderProgressBar() {
    var nav = document.getElementById('progress-bar');
    nav.innerHTML = PHASES.map(function (p) {
      var isActive = p.id === state.currentPhase;
      var isCompleted = p.id < state.currentPhase || (p.id < state.maxUnlockedPhase && !isActive);
      var isClickable = p.id <= state.maxUnlockedPhase && !isActive;

      var classes = ['step-pill'];
      if (isActive) classes.push('active');
      if (isCompleted) classes.push('completed');
      if (isClickable) classes.push('clickable');

      return (
        '<button type="button" class="' + classes.join(' ') + '" data-phase="' + p.id + '" ' +
        (isClickable || isActive ? '' : 'disabled') + '>' +
          '<span class="step-num">' + (isCompleted ? '✓' : p.id) + '</span>' +
          '<span class="step-meta">' +
            '<span class="step-label">' + escapeHtml(p.label) + '</span>' +
            '<span class="step-name">' + p.name + '</span>' +
          '</span>' +
        '</button>'
      );
    }).join('');

    var buttons = nav.querySelectorAll('.step-pill.clickable');
    buttons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = Number(btn.getAttribute('data-phase'));
        goToPhase(target);
      });
    });
  }

  function renderPhaseNote() {
    var noteEl = document.getElementById('phase-note');
    var info = PHASE_NOTES[state.currentPhase];
    var pillsHtml = info.pills.map(function (tag) {
      return '<span class="pill pill-primary">' + escapeHtml(tag) + '</span>';
    }).join(' ');

    noteEl.innerHTML =
      '<div class="phase-note-top">' +
        '<span class="phase-note-title">' + escapeHtml(info.title) + '</span>' +
        '<div>' + pillsHtml + '</div>' +
      '</div>' +
      '<p>' + info.text + '</p>';
  }

  // =========================================================================
  // PANTALLA 1: Registro y Firma Ciega (Autoridad Censal - C)
  // =========================================================================
  function renderPhase1() {
    var av = state.activeVoter;
    var hasKeys = Boolean(av.pubKey && av.privKey);
    var hasBlinded = Boolean(av.blindingFactorR && av.blindedMsg);
    var hasCred = Boolean(av.censusSig && av.censusVerified);

    var registryRows = state.census.registry.map(function (row) {
      var badge = row.signedBlind
        ? '<span class="pill pill-success">Firma ciega emitida (alias desconocido)</span>'
        : '<span class="pill pill-muted">Pendiente de solicitud</span>';
      return (
        '<tr>' +
          '<td><strong>' + escapeHtml(row.citizen) + '</strong></td>' +
          '<td>' + escapeHtml(row.credential) + '</td>' +
          '<td>' + badge + '</td>' +
        '</tr>'
      );
    }).join('');

    var html =
      '<div class="phase-header">' +
        '<div>' +
          '<h2>Fase 1: Registro y Firma Ciega</h2>' +
          '<p class="phase-subtitle">Obtén un alias criptográfico autorizado sin que la Autoridad Censal pueda vincularlo a tu identidad civil.</p>' +
        '</div>' +
        '<span class="entity-tag">Entidad: Autoridad Censal (C)</span>' +
      '</div>' +

      '<div class="grid-2">' +
        '<div class="card card-subtle">' +
          '<div class="card-title">' +
            '<span>Identidad Civil Verificada</span>' +
            '<span class="pill pill-success">DNIe válido</span>' +
          '</div>' +
          '<div class="kv-row"><span class="kv-label">Ciudadano</span><strong>' + escapeHtml(av.citizen) + '</strong></div>' +
          '<div class="kv-row"><span class="kv-label">Acreditación</span><span>' + escapeHtml(av.credential) + '</span></div>' +
          '<div class="kv-row"><span class="kv-label">Clave pública K<sub>C</sub> (320 bits)</span><span class="mono">' + hexFromBigInt(state.census.pubKey.n, 8, 8) + '</span></div>' +
        '</div>' +

        '<div class="card">' +
          '<div class="card-title">' +
            '<span>Tablón del Censo (solo identidades civiles)</span>' +
            '<span class="pill pill-muted">' + state.census.registry.length + ' ciudadanos</span>' +
          '</div>' +
          '<table class="clean-table">' +
            '<thead><tr><th>Ciudadano</th><th>Documento</th><th>Estado</th></tr></thead>' +
            '<tbody>' + registryRows + '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>' +

      '<div class="action-steps">' +
        // Paso 1.1
        '<div class="action-step ' + (hasKeys ? 'done' : '') + '">' +
          '<div class="action-step-top">' +
            '<div>' +
              '<strong>Paso 1.1 · Generar identidad anónima local</strong>' +
              '<div class="phase-subtitle">Crea un par de claves RSA de 264 bits exclusivo para este debate.</div>' +
            '</div>' +
            '<button id="btn-gen-keys" type="button" class="btn ' + (hasKeys ? 'btn-secondary' : 'btn-primary') + '">' +
              '1. Generar par de claves Alias (K<sub>V1</sub>, K<sub>V1</sub><sup>−1</sup>)' +
            '</button>' +
          '</div>' +
          (hasKeys
            ? '<div class="crypto-box">' +
                '<span class="label">Clave pública del alias K<sub>V1</sub> (módulo n de 264 bits, e = 65537):</span>' +
                CryptoEngine.bigIntToHex(av.pubKey.n) +
                '<div style="margin-top:8px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
                  '<span class="label" style="margin:0;">Clave privada secreta K<sub>V1</sub><sup>−1</sup> (exponente d): ' +
                    (av.showPrivKey ? CryptoEngine.bigIntToHex(av.privKey.d) : '•••••••••••••••••••••••• (oculta en tu dispositivo)') +
                  '</span>' +
                  '<button id="btn-toggle-priv" type="button" class="btn btn-ghost btn-sm" style="color:#cbd5e1;border-color:#334155;">' +
                    (av.showPrivKey ? 'Ocultar K<sub>V1</sub><sup>−1</sup>' : 'Mostrar K<sub>V1</sub><sup>−1</sup>') +
                  '</button>' +
                '</div>' +
              '</div>'
            : '') +
        '</div>' +

        // Paso 1.2
        '<div class="action-step ' + (hasBlinded ? 'done' : '') + '">' +
          '<div class="action-step-top">' +
            '<div>' +
              '<strong>Paso 1.2 · Cegar la clave pública antes de enviarla a C</strong>' +
              '<div class="phase-subtitle">Multiplica K<sub>V1</sub> por un factor aleatorio secreto r elevado a K<sub>C</sub> módulo n<sub>C</sub>.</div>' +
            '</div>' +
            '<button id="btn-blind" type="button" class="btn ' + (hasBlinded ? 'btn-secondary' : 'btn-primary') + '" ' + (hasKeys ? '' : 'disabled') + '>' +
              '2. Cegar clave pública (m\' = K<sub>V1</sub> · r<sup>K<sub>C</sub></sup> mod n<sub>C</sub>)' +
            '</button>' +
          '</div>' +
          (hasBlinded
            ? '<div class="crypto-box">' +
                '<span class="label">Factor de cegamiento secreto r (solo conocido por el votante):</span>' +
                hexFromBigInt(av.blindingFactorR, 18, 16) +
                '<span class="label" style="margin-top:6px;">Valor cegado m\' enviado a C (indistinguible del azar):</span>' +
                hexFromBigInt(av.blindedMsg, 18, 16) +
              '</div>'
            : '') +
        '</div>' +

        // Paso 1.3
        '<div class="action-step ' + (hasCred ? 'done' : '') + '">' +
          '<div class="action-step-top">' +
            '<div>' +
              '<strong>Paso 1.3 · Firma ciega de C y descegamiento local</strong>' +
              '<div class="phase-subtitle">C firma m\' con K<sub>C</sub><sup>−1</sup> y el votante multiplica por r<sup>−1</sup> mod n<sub>C</sub> para obtener la firma válida sobre K<sub>V1</sub>.</div>' +
            '</div>' +
            '<button id="btn-unblind" type="button" class="btn ' + (hasCred ? 'btn-secondary' : 'btn-primary') + '" ' + (hasBlinded ? '' : 'disabled') + '>' +
              '3. Solicitar Firma Ciega a C y Descegar (r<sup>−1</sup>)' +
            '</button>' +
          '</div>' +
          (hasCred
            ? '<div class="crypto-box success">' +
                '<span class="label">Credencial anónima final { K<sub>V1</sub>, Firmar(K<sub>V1</sub>, K<sub>C</sub><sup>−1</sup>) }:</span>' +
                'K<sub>V1</sub> = ' + hexFromBigInt(av.pubKey.n, 14, 12) + '<br/>' +
                'Firma descegada s = ' + hexFromBigInt(av.censusSig, 14, 12) + '<br/>' +
                'Verificación matemática: s<sup>K<sub>C</sub></sup> mod n<sub>C</sub> === K<sub>V1</sub> ✓ (autorizada por C, imposible de vincular a ' + escapeHtml(av.citizen) + ')' +
              '</div>'
            : '') +
        '</div>' +
      '</div>' +

      '<div class="phase-footer">' +
        '<span class="phase-subtitle">' + (hasCred ? 'Credencial lista para presentarse ante el Sistema de Votación.' : 'Completa los 3 pasos para obtener tu credencial ciega.') + '</span>' +
        '<button id="btn-next-1" type="button" class="btn btn-primary" ' + (hasCred ? '' : 'disabled') + '>' +
          'Ir a Fase 2: Acceso Anónimo →' +
        '</button>' +
      '</div>';

    var container = document.getElementById('phase-view');
    container.innerHTML = html;

    document.getElementById('btn-gen-keys').addEventListener('click', function () {
      var kp = CryptoEngine.generateRSAKeyPair(264);
      av.pubKey = kp.pubKey;
      av.privKey = kp.privKey;
      // Reiniciar pasos dependientes si se regenera la clave
      av.blindingFactorR = null;
      av.blindedMsg = null;
      av.blindSigFromC = null;
      av.rInv = null;
      av.censusSig = null;
      av.censusVerified = false;
      av.challengeM = null;
      av.challengeSig = null;
      av.admittedInVS = false;
      av.sheetSignature = null;
      state.census.registry[0].signedBlind = false;
      state.maxUnlockedPhase = 1;
      render();
    });

    var togglePrivBtn = document.getElementById('btn-toggle-priv');
    if (togglePrivBtn) {
      togglePrivBtn.addEventListener('click', function () {
        av.showPrivKey = !av.showPrivKey;
        render();
      });
    }

    document.getElementById('btn-blind').addEventListener('click', function () {
      var blind = CryptoEngine.blindMessage(av.pubKey.n, state.census.pubKey);
      av.blindingFactorR = blind.r;
      av.blindedMsg = blind.blinded;
      av.blindSigFromC = null;
      av.rInv = null;
      av.censusSig = null;
      av.censusVerified = false;
      state.census.registry[0].signedBlind = false;
      render();
    });

    document.getElementById('btn-unblind').addEventListener('click', function () {
      var blindSig = CryptoEngine.signBlind(av.blindedMsg, state.census.privKey);
      var unblinded = CryptoEngine.unblindSignature(blindSig, av.blindingFactorR, state.census.pubKey);
      var valid = CryptoEngine.verifyBlindSignature(av.pubKey.n, unblinded.signature, state.census.pubKey);

      av.blindSigFromC = blindSig;
      av.rInv = unblinded.rInv;
      av.censusSig = unblinded.signature;
      av.censusVerified = valid;
      state.census.registry[0].signedBlind = valid;
      if (valid && state.maxUnlockedPhase < 2) {
        state.maxUnlockedPhase = 2;
      }
      render();
    });

    document.getElementById('btn-next-1').addEventListener('click', function () {
      state.maxUnlockedPhase = Math.max(state.maxUnlockedPhase, 2);
      goToPhase(2);
    });
  }

  // =========================================================================
  // PANTALLA 2: Acceso Anónimo y Reto-Respuesta (Sistema de Votación - VS)
  // =========================================================================
  function renderPhase2() {
    var av = state.activeVoter;
    var hasChallenge = Boolean(av.challengeM);
    var isAdmitted = Boolean(av.admittedInVS);

    var boardRows = [];
    if (isAdmitted) {
      boardRows.push({
        alias: av.aliasLabel + ' (Tú)',
        pubHex: hexFromBigInt(av.pubKey.n, 8, 8),
        status: 'Admitido · Reto firmado ✓',
        highlight: true
      });
    }
    state.simulatedVoters.forEach(function (sv) {
      boardRows.push({
        alias: sv.alias,
        pubHex: hexFromBigInt(sv.pubKey.n, 8, 8),
        status: 'Admitido · Reto firmado ✓',
        highlight: false
      });
    });

    var html =
      '<div class="phase-header">' +
        '<div>' +
          '<h2>Fase 2: Acceso Anónimo y Reto-Respuesta</h2>' +
          '<p class="phase-subtitle">Autentica tu alias ante el Sistema de Votación (VS) sin exponer tu IP física ni permitir ataques de repetición.</p>' +
        '</div>' +
        '<span class="entity-tag">Entidad: Sistema de Votación (VS)</span>' +
      '</div>' +

      '<div class="tor-panel ' + (av.torEnabled ? 'active' : 'inactive') + '">' +
        '<label class="switch-wrap">' +
          '<input id="chk-tor" type="checkbox" ' + (av.torEnabled ? 'checked' : '') + ' />' +
          '<span>Canal Anónimo (Tor / VPN activado)</span>' +
        '</label>' +
        '<div class="route-diagram">' +
          (av.torEnabled
            ? '<span class="route-node">Votante</span> → <span class="route-node">Nodos Tor / VPN</span> → <span class="route-node">VS (ve IP salida: 185.220.101.4)</span>'
            : '<span class="route-node">Votante</span> → <span class="route-node" style="color:var(--rose);border-color:var(--rose-border);">Conexión directa (IP real expuesta: 83.45.19.102)</span>') +
        '</div>' +
      '</div>' +

      (!av.torEnabled
        ? '<div class="card card-danger"><div class="card-title">Riesgo de correlación física</div><span class="phase-subtitle">Sin canal anónimo, el VS podría registrar tu IP real y asociarla temporalmente al alias. Activa Tor / VPN para continuar.</span></div>'
        : '') +

      '<div class="action-steps">' +
        '<div class="action-step ' + (hasChallenge ? 'done' : '') + '">' +
          '<div class="action-step-top">' +
            '<div>' +
              '<strong>Paso 2.1 · Presentar credencial anónima al VS</strong>' +
              '<div class="phase-subtitle">El VS verifica la firma de C sobre K<sub>V1</sub> usando K<sub>C</sub> y emite un reto aleatorio fresco m.</div>' +
            '</div>' +
            '<button id="btn-present-alias" type="button" class="btn ' + (hasChallenge ? 'btn-secondary' : 'btn-primary') + '" ' + (av.torEnabled ? '' : 'disabled') + '>' +
              'Presentar Alias al VS' +
            '</button>' +
          '</div>' +
          (hasChallenge
            ? '<div class="crypto-box">' +
                '<span class="label">Verificación de C por el VS: Firmar(K<sub>V1</sub>, K<sub>C</sub><sup>−1</sup>)<sup>K<sub>C</sub></sup> mod n<sub>C</sub> === K<sub>V1</sub> ✓</span>' +
                '<span class="label" style="margin-top:6px;">Reto aleatorio m (128 bits) emitido por el VS:</span>' +
                CryptoEngine.bigIntToHex(av.challengeM) +
              '</div>'
            : '') +
        '</div>' +

        '<div class="action-step ' + (isAdmitted ? 'done' : '') + '">' +
          '<div class="action-step-top">' +
            '<div>' +
              '<strong>Paso 2.2 · Responder al reto con tu clave privada K<sub>V1</sub><sup>−1</sup></strong>' +
              '<div class="phase-subtitle">Firma m con K<sub>V1</sub><sup>−1</sup> para probar que controlas el alias e inscribirlo en el tablón del VS.</div>' +
            '</div>' +
            '<button id="btn-sign-challenge" type="button" class="btn ' + (isAdmitted ? 'btn-secondary' : 'btn-primary') + '" ' + (hasChallenge && av.torEnabled ? '' : 'disabled') + '>' +
              'Firmar Reto (Firmar(m, K<sub>V1</sub><sup>−1</sup>))' +
            '</button>' +
          '</div>' +
          (isAdmitted
            ? '<div class="crypto-box success">' +
                '<span class="label">Firma del reto verificada por el VS con K<sub>V1</sub>:</span>' +
                hexFromBigInt(av.challengeSig, 16, 14) + '<br/>' +
                'Comprobación: sig<sup>K<sub>V1</sub></sup> mod n<sub>V1</sub> === m ✓ · Alias 1 admitido en el debate.' +
              '</div>'
            : '') +
        '</div>' +
      '</div>' +

      '<div class="card">' +
        '<div class="card-title">' +
          '<span>Tablón Público del VS (Alias Admitidos)</span>' +
          '<span class="pill ' + (isAdmitted ? 'pill-success' : 'pill-muted') + '">' + boardRows.length + ' / 4 admitidos</span>' +
        '</div>' +
        '<table class="clean-table">' +
          '<thead><tr><th>Alias</th><th>Clave Pública (K<sub>Vj</sub>)</th><th>Estado en VS</th></tr></thead>' +
          '<tbody>' +
            boardRows.map(function (r) {
              return (
                '<tr style="' + (r.highlight ? 'background:var(--primary-soft);' : '') + '">' +
                  '<td><strong>' + escapeHtml(r.alias) + '</strong></td>' +
                  '<td class="mono">' + escapeHtml(r.pubHex) + '</td>' +
                  '<td><span class="pill pill-success">' + escapeHtml(r.status) + '</span></td>' +
                '</tr>'
              );
            }).join('') +
          '</tbody>' +
        '</table>' +
      '</div>' +

      '<div class="phase-footer">' +
        '<button id="btn-back-2" type="button" class="btn btn-secondary">← Volver a Fase 1</button>' +
        '<button id="btn-next-2" type="button" class="btn btn-primary" ' + (isAdmitted ? '' : 'disabled') + '>' +
          'Ir a Fase 3: Debate y Votación →' +
        '</button>' +
      '</div>';

    document.getElementById('phase-view').innerHTML = html;

    document.getElementById('chk-tor').addEventListener('change', function (e) {
      av.torEnabled = e.target.checked;
      render();
    });

    document.getElementById('btn-present-alias').addEventListener('click', function () {
      var validC = CryptoEngine.verifyBlindSignature(av.pubKey.n, av.censusSig, state.census.pubKey);
      if (!validC) return;
      av.challengeM = CryptoEngine.randomChallenge(128);
      av.challengeSig = null;
      av.admittedInVS = false;
      render();
    });

    document.getElementById('btn-sign-challenge').addEventListener('click', function () {
      if (!av.challengeM) return;
      var sig = CryptoEngine.signBigInt(av.challengeM, av.privKey);
      var ok = CryptoEngine.verifyBigInt(av.challengeM, sig, av.pubKey);
      if (ok) {
        av.challengeSig = sig;
        av.admittedInVS = true;
        state.maxUnlockedPhase = Math.max(state.maxUnlockedPhase, 3);
      }
      render();
    });

    document.getElementById('btn-back-2').addEventListener('click', function () {
      goToPhase(1);
    });

    document.getElementById('btn-next-2').addEventListener('click', function () {
      state.maxUnlockedPhase = Math.max(state.maxUnlockedPhase, 3);
      goToPhase(3);
    });
  }

  // =========================================================================
  // PANTALLA 3: Debate Abierto y Votación Flexible (Paso b.5)
  // =========================================================================
  function renderPhase3() {
    var av = state.activeVoter;
    var f = av.form;

    var simCommentsHtml = state.simulatedVoters.map(function (sv) {
      return (
        '<div class="debate-item">' +
          '<div class="debate-meta">' +
            '<strong>' + escapeHtml(sv.alias) + ' · <span class="mono" style="font-weight:400;color:var(--text-light);">' + escapeHtml(sv.timestamp) + '</span></strong>' +
            '<span class="pill pill-muted">🔒 Voto oculto hasta el cierre</span>' +
          '</div>' +
          '<p class="debate-body">' + escapeHtml(sv.comment) + '</p>' +
        '</div>'
      );
    }).join('');

    var userCommentHtml = av.commentPosted && av.comment.trim()
      ? '<div class="debate-item user-comment">' +
          '<div class="debate-meta">' +
            '<strong>' + escapeHtml(av.aliasLabel) + ' (Tú)</strong>' +
            '<span class="pill pill-primary">Publicado en el debate</span>' +
          '</div>' +
          '<p class="debate-body">' + escapeHtml(av.comment.trim()) + '</p>' +
        '</div>'
      : '';

    var html =
      '<div class="phase-header">' +
        '<div>' +
          '<h2>Fase 3: Debate Abierto y Votación Flexible (Paso b.5)</h2>' +
          '<p class="phase-subtitle">Contexto: <strong>' + escapeHtml(state.proposalTitle) + '</strong> (adaptado de la Fig. 7 del artículo).</p>' +
        '</div>' +
        '<span class="entity-tag">' + (av.voteVersion > 0 ? 'Voto guardado (rev. #' + av.voteVersion + ')' : 'Voto editable hasta el cierre') + '</span>' +
      '</div>' +

      '<div class="grid-2">' +
        // Columna izquierda: Hilo de debate + estado oculto de los otros votantes
        '<div class="card">' +
          '<div class="card-title">' +
            '<span>Hilo de Debate Público</span>' +
            '<span class="pill pill-warning">Votos ajenos ocultos</span>' +
          '</div>' +
          '<div class="debate-list">' +
            simCommentsHtml +
            userCommentHtml +
          '</div>' +
          '<div style="display:flex;flex-direction:column;gap:8px;margin-top:4px;">' +
            '<label for="txt-comment" class="kv-label" style="font-size:0.82rem;">Tu comentario de texto libre (visible para todos en el debate):</label>' +
            '<textarea id="txt-comment" class="textarea-field" placeholder="Escribe tu argumento sobre presupuesto, reciclaje o sanciones...">' + escapeHtml(av.comment) + '</textarea>' +
            '<div style="display:flex;justify-content:flex-end;">' +
              '<button id="btn-post-comment" type="button" class="btn btn-secondary btn-sm">Publicar / Actualizar comentario</button>' +
            '</div>' +
          '</div>' +
        '</div>' +

        // Columna derecha: 4 propuestas heterogéneas
        '<div class="card">' +
          '<div class="card-title">' +
            '<span>Tu Voto Flexible (4 propuestas heterogéneas)</span>' +
            '<span class="pill pill-primary">' + escapeHtml(av.aliasLabel) + '</span>' +
          '</div>' +

          // 1. Presupuesto Global (a_i)
          '<div class="proposal-card">' +
            '<div class="proposal-header">' +
              '<span class="proposal-title">1. Presupuesto Global (a<sub>1</sub>)</span>' +
              '<label class="abstain-check"><input id="abs-a" type="checkbox" ' + (!f.a_active ? 'checked' : '') + ' /> Abstenerse</label>' +
            '</div>' +
            '<div class="input-row">' +
              '<input id="inp-a" type="number" min="1" max="100" step="0.5" class="input-field" style="width:110px;" value="' + escapeHtml(f.a_i) + '" ' + (!f.a_active ? 'disabled' : '') + ' />' +
              '<span class="kv-label">millones de € (valor continuo)</span>' +
            '</div>' +
          '</div>' +

          // 2. Reparto de Partidas (b_i, d_i)
          '<div class="proposal-card">' +
            '<div class="proposal-header">' +
              '<span class="proposal-title">2. Prioridad de Partidas (b<sub>1</sub>, d<sub>1</sub>)</span>' +
              '<span class="pill pill-muted">Abstención independiente</span>' +
            '</div>' +
            '<div class="kv-label" style="font-size:0.78rem;">Valora cada partida de 0 a 100 pts de forma independiente; abstenerse en una no la penaliza ni fija la otra.</div>' +
            '<div class="kv-row" style="padding:4px 0;">' +
              '<div class="input-row">' +
                '<span style="min-width:142px;font-size:0.84rem;">Mobiliario Urbano (b<sub>1</sub>):</span>' +
                '<input id="inp-b" type="number" min="0" max="100" class="input-field" style="width:82px;" value="' + escapeHtml(f.b_i) + '" ' + (!f.b_active ? 'disabled' : '') + ' />' +
                '<span class="kv-label">pts</span>' +
              '</div>' +
              '<label class="abstain-check"><input id="abs-b" type="checkbox" ' + (!f.b_active ? 'checked' : '') + ' /> Abstenerse</label>' +
            '</div>' +
            '<div class="kv-row" style="padding:4px 0;border-bottom:none;">' +
              '<div class="input-row">' +
                '<span style="min-width:142px;font-size:0.84rem;">Reciclaje (d<sub>1</sub>):</span>' +
                '<input id="inp-d" type="number" min="0" max="100" class="input-field" style="width:82px;" value="' + escapeHtml(f.d_i) + '" ' + (!f.d_active ? 'disabled' : '') + ' />' +
                '<span class="kv-label">pts</span>' +
              '</div>' +
              '<label class="abstain-check"><input id="abs-d" type="checkbox" ' + (!f.d_active ? 'checked' : '') + ' /> Abstenerse</label>' +
            '</div>' +
          '</div>' +

          // 3. Multa por no reciclar (e_i, f_i)
          '<div class="proposal-card">' +
            '<div class="proposal-header">' +
              '<span class="proposal-title">3. Multa por no reciclar (e<sub>1</sub>, f<sub>1</sub>)</span>' +
              '<label class="abstain-check"><input id="abs-multa" type="checkbox" ' + (!f.multa_active ? 'checked' : '') + ' /> Abstenerse</label>' +
            '</div>' +
            '<div class="input-row">' +
              '<span style="font-size:0.83rem;min-width:160px;">Acuerdo e<sub>1</sub>: <strong id="lbl-e">' + escapeHtml(f.e_i) + '%</strong></span>' +
              '<input id="inp-e" type="range" min="0" max="100" step="5" value="' + escapeHtml(f.e_i) + '" ' + (!f.multa_active ? 'disabled' : '') + ' style="flex:1;" />' +
            '</div>' +
            '<div class="input-row">' +
              '<span style="font-size:0.83rem;min-width:160px;">Cuantía f<sub>1</sub> (€):</span>' +
              '<input id="inp-f" type="number" min="0" max="2000" step="10" class="input-field" style="width:100px;" value="' + escapeHtml(f.f_i) + '" ' + (!f.multa_active ? 'disabled' : '') + ' />' +
              '<span class="kv-label">€ (ponderada por e<sub>1</sub>)</span>' +
            '</div>' +
          '</div>' +

          // 4. Modelo de Tasa Fiscal
          '<div class="proposal-card">' +
            '<div class="proposal-header">' +
              '<span class="proposal-title">4. Modelo de Tasa Fiscal</span>' +
            '</div>' +
            '<div class="radio-group">' +
              ['Quien contamina paga', 'Tasa fija', 'Abstenerse'].map(function (opt) {
                var selected = f.tasa === opt;
                return (
                  '<label class="radio-pill ' + (selected ? 'selected' : '') + '">' +
                    '<input type="radio" name="tasa-opt" value="' + escapeHtml(opt) + '" ' + (selected ? 'checked' : '') + ' />' +
                    '<span>' + escapeHtml(opt) + '</span>' +
                  '</label>'
                );
              }).join('') +
            '</div>' +
          '</div>' +

          '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">' +
            '<button id="btn-save-vote" type="button" class="btn btn-secondary">Registrar / Modificar mi voto</button>' +
            '<span id="vote-feedback" class="kv-label" style="font-size:0.8rem;">' +
              (av.voteVersion > 0 ? '✓ Voto registrado (revisión #' + av.voteVersion + ')' : 'Modificable libremente antes del cierre.') +
            '</span>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="phase-footer">' +
        '<button id="btn-back-3" type="button" class="btn btn-secondary">← Volver a Fase 2</button>' +
        '<button id="btn-next-3" type="button" class="btn btn-primary">Cerrar Debate y Generar Hoja de Balance (B<sub>1</sub>) →</button>' +
      '</div>';

    document.getElementById('phase-view').innerHTML = html;

    function syncFormFromDom() {
      f.a_active = !document.getElementById('abs-a').checked;
      f.a_i = Math.max(0, Number(document.getElementById('inp-a').value || 0));
      f.b_active = !document.getElementById('abs-b').checked;
      f.b_i = Math.max(0, Number(document.getElementById('inp-b').value || 0));
      f.d_active = !document.getElementById('abs-d').checked;
      f.d_i = Math.max(0, Number(document.getElementById('inp-d').value || 0));
      f.multa_active = !document.getElementById('abs-multa').checked;
      f.e_i = Math.min(100, Math.max(0, Number(document.getElementById('inp-e').value || 0)));
      f.f_i = Math.max(0, Number(document.getElementById('inp-f').value || 0));
      var checkedRadio = document.querySelector('input[name="tasa-opt"]:checked');
      if (checkedRadio) {
        f.tasa = checkedRadio.value;
      }
      av.comment = document.getElementById('txt-comment').value;
    }

    function invalidateDownstreamSignatures() {
      av.sheetSignature = null;
      av.tampered = false;
      av.tamperInfo = null;
      av.disputeRejected = false;
      state.auditResult = null;
    }

    ['abs-a', 'abs-b', 'abs-d', 'abs-multa'].forEach(function (id) {
      document.getElementById(id).addEventListener('change', function () {
        syncFormFromDom();
        invalidateDownstreamSignatures();
        render();
      });
    });

    document.getElementById('inp-e').addEventListener('input', function (e) {
      f.e_i = Number(e.target.value);
      document.getElementById('lbl-e').textContent = f.e_i + '%';
    });

    document.querySelectorAll('input[name="tasa-opt"]').forEach(function (radio) {
      radio.addEventListener('change', function () {
        syncFormFromDom();
        invalidateDownstreamSignatures();
        render();
      });
    });

    document.getElementById('btn-post-comment').addEventListener('click', function () {
      syncFormFromDom();
      av.commentPosted = av.comment.trim().length > 0;
      render();
    });

    document.getElementById('btn-save-vote').addEventListener('click', function () {
      syncFormFromDom();
      av.submittedVotes = ProtocolEngine.extractVotesFromForm(f);
      av.voteVersion += 1;
      invalidateDownstreamSignatures();
      render();
    });

    document.getElementById('btn-back-3').addEventListener('click', function () {
      syncFormFromDom();
      goToPhase(2);
    });

    document.getElementById('btn-next-3').addEventListener('click', async function () {
      syncFormFromDom();
      av.submittedVotes = ProtocolEngine.extractVotesFromForm(f);
      if (av.voteVersion === 0) {
        av.voteVersion = 1;
      }
      var newSheet = ProtocolEngine.buildBalanceSheet(av.aliasLabel, av.submittedVotes);
      var newSerialized = ProtocolEngine.serializeBalanceSheet(newSheet);
      var oldSerialized = av.sheet ? ProtocolEngine.serializeBalanceSheet(av.sheet) : null;

      if (oldSerialized !== newSerialized) {
        invalidateDownstreamSignatures();
      }

      av.sheet = newSheet;
      av.serverSheet = JSON.parse(newSerialized);
      av.localHashHex = await CryptoEngine.sha256Hex(newSerialized);
      av.serverHashHex = av.localHashHex;

      state.maxUnlockedPhase = Math.max(state.maxUnlockedPhase, 4);
      goToPhase(4);
    });
  }

  // =========================================================================
  // PANTALLA 4: Cierre, Hoja de Balance (B_1) y Ratificación Individual
  // =========================================================================
  function renderSheetLines(sheet, compareSheet) {
    var v = sheet.votos;
    var cv = compareSheet ? compareSheet.votos : v;
    var rows = [];

    if (typeof v.a_i === 'number') {
      rows.push({
        label: 'Presupuesto Global (a<sub>1</sub>)',
        val: v.a_i + ' M€',
        changed: cv.a_i !== v.a_i
      });
    }
    if (typeof v.b_i === 'number') {
      rows.push({
        label: 'Mobiliario Urbano (b<sub>1</sub>)',
        val: v.b_i + ' pts',
        changed: cv.b_i !== v.b_i
      });
    }
    if (typeof v.d_i === 'number') {
      rows.push({
        label: 'Reciclaje (d<sub>1</sub>)',
        val: v.d_i + ' pts',
        changed: cv.d_i !== v.d_i
      });
    }
    if (v.multa) {
      var mChanged = !cv.multa || cv.multa.e_i !== v.multa.e_i || cv.multa.f_i !== v.multa.f_i;
      rows.push({
        label: 'Multa (e<sub>1</sub>, f<sub>1</sub>)',
        val: v.multa.e_i + '% acuerdo · ' + v.multa.f_i + ' €',
        changed: mChanged
      });
    }
    if (v.tasa) {
      rows.push({
        label: 'Tasa Fiscal',
        val: v.tasa,
        changed: cv.tasa !== v.tasa
      });
    }

    if (rows.length === 0) {
      return '<div class="sheet-line"><span>Todas las propuestas</span><strong>Abstención completa</strong></div>';
    }

    return rows.map(function (r) {
      return (
        '<div class="sheet-line ' + (r.changed ? 'changed' : '') + '">' +
          '<span>' + r.label + '</span>' +
          '<strong>' + escapeHtml(r.val) + (r.changed ? ' ⚠' : '') + '</strong>' +
        '</div>'
      );
    }).join('');
  }

  function renderPhase4() {
    var av = state.activeVoter;
    var hasSigned = Boolean(av.sheetSignature && !av.tampered);
    var isTampered = Boolean(av.tampered);

    var prunedText = av.comment && av.comment.trim()
      ? 'Tu comentario («' + av.comment.trim().slice(0, 90) + (av.comment.trim().length > 90 ? '…' : '') + '») y los de Alias 2, Alias 3 y Alias 4 han sido podados.'
      : 'Los comentarios de debate de Alias 2, Alias 3 y Alias 4 han sido podados del recuento final.';

    var html =
      '<div class="phase-header">' +
        '<div>' +
          '<h2>Fase 4: Cierre, Hoja de Balance (B<sub>1</sub>) y Ratificación Individual</h2>' +
          '<p class="phase-subtitle">Audita tu hoja individual tras la poda de comentarios y ratifica su hash SHA-256 con tu firma.</p>' +
        '</div>' +
        '<span class="entity-tag">Poda + Auditoría Individual</span>' +
      '</div>' +

      '<div class="card card-subtle">' +
        '<div class="card-title">' +
          '<span>Poda de comentarios del debate</span>' +
          '<span class="pill pill-warning">Opiniones excluidas para agilizar el recuento</span>' +
        '</div>' +
        '<p style="margin:0;font-size:0.86rem;color:var(--text-muted);">' + escapeHtml(prunedText) + ' La Hoja de Balance B<sub>1</sub> conserva exclusivamente los votos efectivos emitidos por <strong>' + escapeHtml(av.aliasLabel) + '</strong> (las abstenciones se omiten).</p>' +
      '</div>' +

      '<div class="grid-2">' +
        '<div class="card">' +
          '<div class="card-title">' +
            '<span>Tu Hoja Local Esperada (B<sub>1</sub>)</span>' +
            '<span class="pill pill-primary">Referencia local</span>' +
          '</div>' +
          '<div class="sheet-box">' + renderSheetLines(av.sheet, av.sheet) + '</div>' +
          '<div class="crypto-box">' +
            '<span class="label">Hash SHA-256 local H(B<sub>1</sub>):</span>' +
            escapeHtml(av.localHashHex) +
          '</div>' +
        '</div>' +

        '<div class="card ' + (isTampered ? 'card-danger' : '') + '">' +
          '<div class="card-title">' +
            '<span>Hoja Publicada por el VS (B<sub>1</sub>\')</span>' +
            (isTampered
              ? '<span class="pill pill-danger">¡Manipulación detectada!</span>'
              : '<span class="pill pill-success">Coincide byte a byte ✓</span>') +
          '</div>' +
          '<div class="sheet-box ' + (isTampered ? 'tampered' : '') + '">' +
            renderSheetLines(av.serverSheet, av.sheet) +
          '</div>' +
          '<div class="crypto-box ' + (isTampered ? 'danger' : '') + '">' +
            '<span class="label">Hash SHA-256 del servidor H(B<sub>1</sub>\'):</span>' +
            escapeHtml(av.serverHashHex) +
          '</div>' +
          (isTampered && av.tamperInfo
            ? '<div style="font-size:0.82rem;color:var(--rose);font-weight:600;">' +
                'Alteración simulada en «' + formatMathHtml(escapeHtml(av.tamperInfo.fieldName)) + '»: ' +
                escapeHtml(av.tamperInfo.beforeValue) + ' → ' + escapeHtml(av.tamperInfo.afterValue) +
                '. El hash H(B<sub>1</sub>\') ya no coincide con H(B<sub>1</sub>).' +
              '</div>'
            : '') +
        '</div>' +
      '</div>' +

      '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">' +
        '<div style="display:flex;gap:10px;flex-wrap:wrap;">' +
          '<button id="btn-sign-b1" type="button" class="btn btn-primary" ' + (isTampered ? 'disabled' : '') + '>' +
            (hasSigned ? '✓ Hash H(B<sub>1</sub>) Firmado y Ratificado' : 'Auditar y Firmar Hash (Firmar(H(B<sub>1</sub>), K<sub>V1</sub><sup>−1</sup>))') +
          '</button>' +
          (!isTampered
            ? '<button id="btn-tamper" type="button" class="btn btn-danger">Simular manipulación del VS</button>'
            : '<button id="btn-reject-tamper" type="button" class="btn btn-danger">' +
                (av.disputeRejected ? '✓ Firma rechazada (hoja impugnada)' : 'Rechazar firma por discrepancia') +
              '</button>' +
              '<button id="btn-restore-b1" type="button" class="btn btn-secondary">Restaurar hoja íntegra del VS</button>') +
        '</div>' +
      '</div>' +

      (hasSigned
        ? '<div class="crypto-box success">' +
            '<span class="label">Ratificación criptográfica de B<sub>1</sub> enviada al Tablón Público:</span>' +
            'Firmar(H(B<sub>1</sub>), K<sub>V1</sub><sup>−1</sup>) = ' + hexFromBigInt(av.sheetSignature, 16, 14) + ' · Verificado con K<sub>V1</sub> ✓' +
          '</div>'
        : '') +

      (av.disputeRejected
        ? '<div class="card card-danger">' +
            '<div class="card-title">Has rechazado firmar B<sub>1</sub>\'</div>' +
            '<span class="phase-subtitle">Al no emitir tu firma sobre el hash alterado, la hoja manipulada queda bloqueada e invalidada (resolución de disputas). Pulsa «Restaurar hoja íntegra del VS» para auditar tu voto honesto y continuar.</span>' +
          '</div>'
        : '') +

      '<div class="card card-warning">' +
        '<div class="card-title">' +
          '<span>Aviso del Tablón: Incidencia de Alias 4</span>' +
          '<span class="pill pill-warning">Impugnada</span>' +
        '</div>' +
        '<p style="margin:0;font-size:0.84rem;color:var(--text-muted);">' +
          '<strong>Alias 4</strong> ha impugnado su hoja de balance (no ha firmado su hash por detectar una discrepancia), por lo que será marcada como <strong>Descartada - Sin firma válida</strong> y excluida automáticamente del escrutinio.' +
        '</p>' +
      '</div>' +

      '<div class="phase-footer">' +
        '<button id="btn-back-4" type="button" class="btn btn-secondary">← Volver a Fase 3</button>' +
        '<button id="btn-next-4" type="button" class="btn btn-primary" ' + (hasSigned ? '' : 'disabled') + '>' +
          'Ir a Fase 5: Escrutinio No Lineal y Auditoría →' +
        '</button>' +
      '</div>';

    document.getElementById('phase-view').innerHTML = html;

    document.getElementById('btn-sign-b1').addEventListener('click', function () {
      if (av.tampered) return;
      var hashBigInt = BigInt('0x' + av.localHashHex);
      av.sheetSignature = CryptoEngine.signBigInt(hashBigInt, av.privKey);
      state.auditResult = null;
      state.maxUnlockedPhase = Math.max(state.maxUnlockedPhase, 5);
      render();
    });

    var tamperBtn = document.getElementById('btn-tamper');
    if (tamperBtn) {
      tamperBtn.addEventListener('click', async function () {
        var tamperRes = ProtocolEngine.createTamperedSheet(av.sheet);
        av.serverSheet = tamperRes.tamperedSheet;
        av.serverHashHex = await CryptoEngine.sha256Hex(ProtocolEngine.serializeBalanceSheet(av.serverSheet));
        av.tampered = true;
        av.tamperInfo = {
          fieldName: tamperRes.fieldName,
          beforeValue: tamperRes.beforeValue,
          afterValue: tamperRes.afterValue
        };
        av.sheetSignature = null;
        av.disputeRejected = false;
        state.auditResult = null;
        render();
      });
    }

    var rejectBtn = document.getElementById('btn-reject-tamper');
    if (rejectBtn) {
      rejectBtn.addEventListener('click', function () {
        av.disputeRejected = true;
        av.sheetSignature = null;
        render();
      });
    }

    var restoreBtn = document.getElementById('btn-restore-b1');
    if (restoreBtn) {
      restoreBtn.addEventListener('click', function () {
        av.serverSheet = JSON.parse(ProtocolEngine.serializeBalanceSheet(av.sheet));
        av.serverHashHex = av.localHashHex;
        av.tampered = false;
        av.tamperInfo = null;
        av.disputeRejected = false;
        render();
      });
    }

    document.getElementById('btn-back-4').addEventListener('click', function () {
      goToPhase(3);
    });

    document.getElementById('btn-next-4').addEventListener('click', function () {
      state.maxUnlockedPhase = Math.max(state.maxUnlockedPhase, 5);
      goToPhase(5);
    });
  }

  // =========================================================================
  // PANTALLA 5: Escrutinio No Lineal y Auditoría Universal
  // =========================================================================
  function renderBulletinSheetCard(entry) {
    var isValid = entry.status === 'valid' && entry.signature !== null;
    var v = entry.sheet.votos;
    var lines = [];

    if (typeof v.a_i === 'number') lines.push('<div>a: <strong>' + v.a_i + ' M€</strong></div>');
    if (typeof v.b_i === 'number') lines.push('<div>b (Mobiliario): <strong>' + v.b_i + ' pts</strong></div>');
    if (typeof v.d_i === 'number') lines.push('<div>d (Reciclaje): <strong>' + v.d_i + ' pts</strong></div>');
    if (v.multa) lines.push('<div>Multa: <strong>' + v.multa.e_i + '% · ' + v.multa.f_i + ' €</strong></div>');
    if (v.tasa) lines.push('<div>Tasa: <strong>' + escapeHtml(v.tasa) + '</strong></div>');
    if (lines.length === 0) lines.push('<div><em>Abstención completa</em></div>');

    return (
      '<div class="card ' + (isValid ? 'card-success' : 'card-danger') + '" style="padding:12px;gap:8px;">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">' +
          '<strong>' + escapeHtml(entry.alias) + (entry.isCurrentUser ? ' (Tú)' : '') + '</strong>' +
          '<span class="pill ' + (isValid ? 'pill-success' : 'pill-danger') + '">' +
            (isValid ? 'Válida / Firmada' : 'Descartada') +
          '</span>' +
        '</div>' +
        '<div style="font-size:0.78rem;color:var(--text-muted);display:flex;flex-direction:column;gap:3px;">' +
          lines.join('') +
        '</div>' +
        '<div class="mono" style="font-size:0.7rem;color:var(--text-light);border-top:1px dashed var(--border);padding-top:6px;">' +
          'H: ' + escapeHtml(CryptoEngine.shortHex(entry.hashHex, 8, 6)) + '<br/>' +
          (isValid
            ? 'Firma: ' + hexFromBigInt(entry.signature, 8, 6)
            : '<strong style="color:var(--rose);">Sin firma válida (excluida)</strong>') +
        '</div>' +
      '</div>'
    );
  }

  function renderPhase5() {
    var entries = ProtocolEngine.getPublicBulletinEntries(state);
    var tally = ProtocolEngine.computeTally(entries);

    var maxFineCompare = Math.max(tally.fine.weightedF, tally.fine.simpleF, 1);
    var weightedWidth = Math.round((tally.fine.weightedF / maxFineCompare) * 100);
    var simpleWidth = Math.round((tally.fine.simpleF / maxFineCompare) * 100);

    var aFormula = tally.budget.n > 0
      ? '(' + tally.budget.values.map(function (x) { return x.value; }).join(' + ') + ') / ' + tally.budget.n
      : 'Sin votos válidos';

    var fineFormula = tally.fine.sumE > 0
      ? '(' + tally.fine.pairs.map(function (p) { return p.e_i + '·' + p.f_i; }).join(' + ') + ') / (' + tally.fine.pairs.map(function (p) { return p.e_i; }).join(' + ') + ')'
      : 'Sin votos';

    var fineHeroHtml = '';
    var fineBadgeHtml = '';
    var fineCardExtraClass = '';
    var fineBarsHtml = '';

    if (tally.fine.n === 0) {
      fineHeroHtml = '<div class="tally-metric muted">Sin decisión</div>';
      fineBadgeHtml = '<span class="pill pill-muted">Todos se abstuvieron</span>';
      fineBarsHtml = '<div class="kv-label" style="font-size:0.8rem;">No hay votos válidos para evaluar el umbral del 50%.</div>';
    } else if (tally.fine.thresholdApproved) {
      fineHeroHtml = '<div class="tally-metric">' + tally.fine.weightedF.toFixed(2) + ' €</div>';
      fineBadgeHtml = '<span class="pill pill-success">✓ Multa aprobada (acuerdo ' + tally.fine.meanE.toFixed(1) + '% &gt; 50%)</span>';
      fineBarsHtml =
        '<div class="compare-bar-row">' +
          '<div style="display:flex;justify-content:space-between;font-size:0.78rem;"><span>Media ponderada aprobada (F)</span><strong>' + tally.fine.weightedF.toFixed(2) + ' €</strong></div>' +
          '<div class="compare-bar-track"><div class="compare-bar-fill" style="width:' + weightedWidth + '%;background:var(--primary);"></div></div>' +
          '<div style="display:flex;justify-content:space-between;font-size:0.78rem;color:var(--text-muted);"><span>Si fuese media simple (Σf<sub>i</sub> / n)</span><span>' + tally.fine.simpleF.toFixed(2) + ' €</span></div>' +
          '<div class="compare-bar-track"><div class="compare-bar-fill" style="width:' + simpleWidth + '%;background:#94a3b8;"></div></div>' +
        '</div>' +
        '<div class="kv-label" style="font-size:0.78rem;">' + escapeHtml(fineFormula) + '</div>';
    } else {
      fineCardExtraClass = ' card-danger';
      fineHeroHtml = '<div class="tally-metric rejected">Multa rechazada (0 €)</div>';
      fineBadgeHtml = '<span class="pill pill-danger">✗ No aprobada (acuerdo ' + tally.fine.meanE.toFixed(1) + '% ≤ 50%)</span>';
      fineBarsHtml =
        '<div class="compare-bar-row dimmed">' +
          '<div style="display:flex;justify-content:space-between;font-size:0.78rem;"><span>Referencia no aplicada — Ponderada (F)</span><span>' + tally.fine.weightedF.toFixed(2) + ' €</span></div>' +
          '<div class="compare-bar-track"><div class="compare-bar-fill" style="width:' + weightedWidth + '%;background:var(--rose);"></div></div>' +
          '<div style="display:flex;justify-content:space-between;font-size:0.78rem;color:var(--text-muted);"><span>Referencia — Media simple (Σf<sub>i</sub> / n)</span><span>' + tally.fine.simpleF.toFixed(2) + ' €</span></div>' +
          '<div class="compare-bar-track"><div class="compare-bar-fill" style="width:' + simpleWidth + '%;background:#94a3b8;"></div></div>' +
        '</div>' +
        '<div class="kv-label" style="font-size:0.78rem;">' + escapeHtml(fineFormula) + '</div>';
    }

    var auditHtml = '';
    if (state.auditResult) {
      auditHtml =
        '<div style="display:flex;flex-direction:column;gap:8px;">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">' +
            '<span class="pill ' + (state.auditResult.allPassed ? 'pill-success' : 'pill-danger') + '">' +
              (state.auditResult.allPassed ? '✓ Auditoría Universal Superada (4/4 comprobaciones)' : '✗ Incidencia detectada en la auditoría') +
            '</span>' +
            '<span class="kv-label" style="font-size:0.78rem;">Tiempo de verificación criptográfica: ' + state.auditResult.elapsedMs + ' ms</span>' +
          '</div>' +
          state.auditResult.checks.map(function (chk) {
            return (
              '<div class="audit-check-item ' + (chk.passed ? '' : 'fail') + '">' +
                '<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;">' +
                  '<strong style="font-size:0.86rem;">' + (chk.passed ? '✓ ' : '✗ ') + formatMathHtml(escapeHtml(chk.title)) + '</strong>' +
                  '<span class="pill ' + (chk.passed ? 'pill-success' : 'pill-danger') + '">' + (chk.passed ? 'Verificado' : 'Fallo') + '</span>' +
                '</div>' +
                '<div style="font-size:0.82rem;">' + formatMathHtml(escapeHtml(chk.summary)) + '</div>' +
                '<div class="mono" style="font-size:0.74rem;color:var(--text-muted);">' + formatMathHtml(escapeHtml(chk.detail)) + '</div>' +
              '</div>'
            );
          }).join('') +
        '</div>';
    }

    var html =
      '<div class="phase-header">' +
        '<div>' +
          '<h2>Fase 5: Escrutinio No Lineal y Auditoría Universal</h2>' +
          '<p class="phase-subtitle">Recuento compuesto exclusivamente sobre las ' + tally.validCount + ' hojas válidas y verificación criptográfica completa del tablón.</p>' +
        '</div>' +
        '<span class="entity-tag">Tablón Público Final</span>' +
      '</div>' +

      '<div>' +
        '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;flex-wrap:wrap;gap:8px;">' +
          '<strong style="font-size:0.92rem;">Tablón Público Final (longitud variable según abstenciones)</strong>' +
          '<span class="pill pill-muted">' + pluralize(tally.validCount, 'válida', 'válidas') + ' · ' + pluralize(tally.discardedCount, 'descartada', 'descartadas') + '</span>' +
        '</div>' +
        '<div class="grid-4">' +
          entries.map(renderBulletinSheetCard).join('') +
        '</div>' +
      '</div>' +

      '<div class="grid-2">' +
        // 1. Presupuesto Global (A)
        '<div class="card">' +
          '<div class="card-title">' +
            '<span>1. Presupuesto Global (A)</span>' +
            '<span class="formula-pill">A = Σa<sub>i</sub> / n</span>' +
          '</div>' +
          '<div class="tally-metric">' + (tally.budget.n > 0 ? tally.budget.A.toFixed(2) + ' M€' : 'Sin votos') + '</div>' +
          '<div class="kv-label" style="font-size:0.82rem;">Cálculo: ' + escapeHtml(aFormula) + ' (' + pluralize(tally.budget.abstentions, 'abstención', 'abstenciones') + ')</div>' +
        '</div>' +

        // 2. Reparto Proporcional (B y D)
        '<div class="card">' +
          '<div class="card-title">' +
            '<span>2. Reparto Proporcional (B y D)</span>' +
            '<span class="formula-pill">B = A · <span class="math-mean">b</span> / (<span class="math-mean">b</span> + <span class="math-mean">d</span>)</span>' +
          '</div>' +
          '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px;">' +
            '<div><span class="kv-label">Mobiliario (B):</span> <strong style="color:#2563eb;font-size:1.15rem;">' + tally.allocation.B.toFixed(2) + ' M€</strong> <span class="kv-label">(' + tally.allocation.bSharePct.toFixed(1) + '%)</span></div>' +
            '<div><span class="kv-label">Reciclaje (D):</span> <strong style="color:#059669;font-size:1.15rem;">' + tally.allocation.D.toFixed(2) + ' M€</strong> <span class="kv-label">(' + tally.allocation.dSharePct.toFixed(1) + '%)</span></div>' +
          '</div>' +
          '<div class="stacked-bar" title="Distribución proporcional sobre A">' +
            '<div class="bar-seg-b" style="width:' + tally.allocation.bSharePct.toFixed(1) + '%;"></div>' +
            '<div class="bar-seg-d" style="width:' + tally.allocation.dSharePct.toFixed(1) + '%;"></div>' +
          '</div>' +
          '<div class="kv-label" style="font-size:0.78rem;">' +
            (tally.allocation.denomMeanBD > 0
              ? '<span class="math-mean">b</span> = ' + tally.allocation.sumB + '/' + tally.allocation.nB + ' = ' + tally.allocation.meanB.toFixed(1) + ' pts · ' +
                '<span class="math-mean">d</span> = ' + tally.allocation.sumD + '/' + tally.allocation.nD + ' = ' + tally.allocation.meanD.toFixed(1) + ' pts · ' +
                'A = ' + tally.budget.A.toFixed(2) + ' M€'
              : 'Sin votos válidos en las partidas') +
          '</div>' +
        '</div>' +

        // 3. Multa por no reciclar (F)
        '<div class="card' + fineCardExtraClass + '">' +
          '<div class="card-title">' +
            '<span>3. Multa por no reciclar (F)</span>' +
            '<span class="formula-pill">F = Σ(e<sub>i</sub>·f<sub>i</sub>) / Σe<sub>i</sub></span>' +
          '</div>' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
            fineHeroHtml +
            fineBadgeHtml +
          '</div>' +
          fineBarsHtml +
        '</div>' +

        // 4. Modelo de Tasa Fiscal
        '<div class="card">' +
          '<div class="card-title">' +
            '<span>4. Modelo de Tasa Fiscal</span>' +
            '<span class="formula-pill">Mayoría simple (sin abstenciones)</span>' +
          '</div>' +
          '<div class="tally-metric" style="font-size:1.25rem;">' + escapeHtml(tally.tax.winner) + '</div>' +
          '<div class="kv-row"><span class="kv-label">Quien contamina paga</span><strong>' + pluralize(tally.tax.counts['Quien contamina paga'], 'voto', 'votos') + '</strong></div>' +
          '<div class="kv-row"><span class="kv-label">Tasa fija</span><strong>' + pluralize(tally.tax.counts['Tasa fija'], 'voto', 'votos') + '</strong></div>' +
          '<div class="kv-row"><span class="kv-label">Abstenciones</span><span>' + tally.tax.abstentions + '</span></div>' +
        '</div>' +
      '</div>' +

      '<div class="card">' +
        '<div class="card-title">' +
          '<span>Auditoría Universal Pública</span>' +
          '<button id="btn-audit" type="button" class="btn btn-primary">Verificar Tablón Completo</button>' +
        '</div>' +
        (auditHtml || '<p style="margin:0;font-size:0.86rem;color:var(--text-muted);">Pulsa «Verificar Tablón Completo» para comprobar criptográficamente todas las firmas de C, los hashes SHA-256, las firmas de los alias válidos y el recálculo del escrutinio.</p>') +
      '</div>' +

      '<div class="phase-footer">' +
        '<button id="btn-back-5" type="button" class="btn btn-secondary">← Volver a Fase 4</button>' +
        '<button id="btn-restart-5" type="button" class="btn btn-secondary">Reiniciar demostración desde Fase 1</button>' +
      '</div>';

    document.getElementById('phase-view').innerHTML = html;

    document.getElementById('btn-audit').addEventListener('click', async function () {
      state.auditResult = await ProtocolEngine.runUniversalAudit(state, tally);
      render();
    });

    document.getElementById('btn-back-5').addEventListener('click', function () {
      goToPhase(4);
    });

    document.getElementById('btn-restart-5').addEventListener('click', async function () {
      await initState();
      render();
    });
  }

  function render() {
    renderProgressBar();
    renderPhaseNote();

    if (state.currentPhase === 1) {
      renderPhase1();
    } else if (state.currentPhase === 2) {
      renderPhase2();
    } else if (state.currentPhase === 3) {
      renderPhase3();
    } else if (state.currentPhase === 4) {
      renderPhase4();
    } else if (state.currentPhase === 5) {
      renderPhase5();
    }
  }

  document.addEventListener('DOMContentLoaded', async function () {
    await initState();
    render();

    document.getElementById('btn-reset').addEventListener('click', async function () {
      await initState();
      render();
    });
  });
})();
