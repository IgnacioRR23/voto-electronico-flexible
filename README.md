# Esquema de Votación Electrónica Flexible para Herramientas de Debate

Demostración pedagógica e interactiva en el navegador del protocolo de voto electrónico flexible propuesto por D. A. López García (2016).

## Aviso de uso académico

> **Nota:** Trabajo académico realizado por estudiantes (implementación generada por IA) en la **Universidad de Sevilla (2026)**; no es una herramienta oficial de la universidad. Utiliza claves RSA reducidas (**320 / 264 bits**) para agilizar la demostración en el navegador y funciona 100 % en el lado del cliente con participantes ficticios. **No debe utilizarse en votaciones reales.**

## Archivos del proyecto

- `index.html`: Estructura principal de la aplicación web.
- `styles.css`: Estilos de la interfaz.
- `crypto.js`: Primitivas criptográficas en el navegador.
- `protocol.js`: Lógica de las fases del protocolo de votación.
- `app.js`: Controlador de la interfaz y simulación paso a paso.

## Fragmentos clave de la implementación

Para evitar sobrecargar la memoria escrita con código fuente, se recogen aquí las dos primitivas más representativas del prototipo:

### 1. Cegamiento y descegamiento RSA de Chaum (`crypto.js`)

Implementa mediante aritmética entera de precisión arbitraria (`BigInt`) la ocultación de la clave pública del alias $K_{Vj}$ con el factor aleatorio $r$ y la retirada posterior del cegamiento con $r^{-1} \pmod{n_C}$:

    function blindMessage(msgBigInt, pubKeyC) {
      while (true) {
        const r = randomBigIntRange(2n, pubKeyC.n - 2n);
        if (gcd(r, pubKeyC.n) !== 1n) continue;
        const rPowE = modPow(r, pubKeyC.e, pubKeyC.n);
        const blinded = (msgBigInt * rPowE) % pubKeyC.n; // m' = K_Vj * r^(e_C) mod n_C
        return { r: r, blinded: blinded };
      }
    }

    function unblindSignature(blindSig, r, pubKeyC) {
      const rInv = modInverse(r, pubKeyC.n);
      const signature = (blindSig * rInv) % pubKeyC.n;     // s = s' * r^(-1) mod n_C
      return { rInv: rInv, signature: signature };
    }

### 2. Escrutinio compuesto no lineal (`protocol.js`)

Calcula sobre las hojas de balance válidas el reparto proporcional de partidas ($B$ y $D$) dependiente del presupuesto aprobado ($A$) y la multa ponderada $F = \frac{\sum (e_i \cdot f_i)}{\sum e_i}$ tras superar el umbral de acuerdo del 50 %:

    var B = denomMeanBD > 0 ? A * (meanB / denomMeanBD) : 0;
    var D = denomMeanBD > 0 ? A * (meanD / denomMeanBD) : 0;

    var sumE = multaPairs.reduce(function (acc, item) { return acc + item.e_i; }, 0);
    var sumEF = multaPairs.reduce(function (acc, item) { return acc + item.e_i * item.f_i; }, 0);
    var meanE = multaPairs.length > 0 ? sumE / multaPairs.length : 0;
    var thresholdApproved = meanE > 50;
    var weightedF = sumE > 0 ? sumEF / sumE : 0;
