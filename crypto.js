/**
 * crypto.js — Motor criptográfico en cliente (BigInt + Web Crypto API).
 *
 * Implementa:
 *  - Aritmética modular con BigInt (exponenciación rápida, Euclides extendido, inverso modular).
 *  - Generación de primos (división por pequeños primos + Miller-Rabin) y claves RSA.
 *  - Firma ciega RSA de Chaum: m' = m * r^e (mod n), s' = (m')^d (mod n), s = s' * r^-1 (mod n).
 *  - Hash SHA-256 mediante Web Crypto API con respaldo puro en JS (FIPS 180-4) para entornos sin crypto.subtle.
 */
(function (root) {
  'use strict';

  const SMALL_PRIMES = [
    3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n, 41n, 43n, 47n,
    53n, 59n, 61n, 67n, 71n, 73n, 79n, 83n, 89n, 97n, 101n, 103n, 107n,
    109n, 113n, 127n, 131n, 137n, 139n, 149n, 151n, 157n, 163n, 167n,
    173n, 179n, 181n, 191n, 193n, 197n, 199n, 211n, 223n, 227n, 229n,
    233n, 239n, 241n, 251n
  ];

  function getWebCrypto() {
    if (typeof globalThis !== 'undefined' && globalThis.crypto) {
      return globalThis.crypto;
    }
    if (typeof require === 'function') {
      try {
        return require('crypto').webcrypto;
      } catch (_err) {
        return null;
      }
    }
    return null;
  }

  function randomBytes(byteCount) {
    const buf = new Uint8Array(byteCount);
    const wc = getWebCrypto();
    if (wc && typeof wc.getRandomValues === 'function') {
      wc.getRandomValues(buf);
      return buf;
    }
    // Respaldo de emergencia si el entorno no expone getRandomValues
    for (let i = 0; i < byteCount; i++) {
      buf[i] = Math.floor(Math.random() * 256);
    }
    return buf;
  }

  function bytesToBigInt(bytes) {
    let hex = '';
    for (let i = 0; i < bytes.length; i++) {
      hex += bytes[i].toString(16).padStart(2, '0');
    }
    return hex ? BigInt('0x' + hex) : 0n;
  }

  function randomBigInt(bits) {
    if (bits <= 0) return 0n;
    const byteCount = Math.ceil(bits / 8);
    const bytes = randomBytes(byteCount);
    const excessBits = byteCount * 8 - bits;
    if (excessBits > 0) {
      bytes[0] &= (1 << (8 - excessBits)) - 1;
    }
    return bytesToBigInt(bytes);
  }

  function randomBigIntRange(min, max) {
    if (max <= min) {
      throw new Error('Rango inválido para randomBigIntRange');
    }
    const span = max - min + 1n;
    const bits = span.toString(2).length;
    while (true) {
      const candidate = randomBigInt(bits);
      if (candidate < span) {
        return min + candidate;
      }
    }
  }

  function modPow(base, exp, mod) {
    if (mod === 1n) return 0n;
    let result = 1n;
    let b = ((base % mod) + mod) % mod;
    let e = exp;
    while (e > 0n) {
      if ((e & 1n) === 1n) {
        result = (result * b) % mod;
      }
      e >>= 1n;
      b = (b * b) % mod;
    }
    return result;
  }

  function gcd(a, b) {
    let x = a < 0n ? -a : a;
    let y = b < 0n ? -b : b;
    while (y !== 0n) {
      const t = x % y;
      x = y;
      y = t;
    }
    return x;
  }

  function modInverse(a, m) {
    let oldR = ((a % m) + m) % m;
    let r = m;
    let oldS = 1n;
    let s = 0n;

    while (r !== 0n) {
      const q = oldR / r;
      const nextR = oldR - q * r;
      oldR = r;
      r = nextR;

      const nextS = oldS - q * s;
      oldS = s;
      s = nextS;
    }

    if (oldR !== 1n) {
      throw new Error('No existe inverso modular (gcd != 1)');
    }
    return ((oldS % m) + m) % m;
  }

  function isProbablePrime(n, rounds) {
    const iter = typeof rounds === 'number' ? rounds : 16;
    if (n < 2n) return false;
    if (n === 2n) return true;
    if ((n & 1n) === 0n) return false;

    for (let i = 0; i < SMALL_PRIMES.length; i++) {
      const p = SMALL_PRIMES[i];
      if (n === p) return true;
      if (n % p === 0n) return false;
    }

    let d = n - 1n;
    let s = 0n;
    while ((d & 1n) === 0n) {
      d >>= 1n;
      s += 1n;
    }

    for (let i = 0; i < iter; i++) {
      const a = randomBigIntRange(2n, n - 2n);
      let x = modPow(a, d, n);
      if (x === 1n || x === n - 1n) continue;

      let composite = true;
      for (let r = 1n; r < s; r++) {
        x = (x * x) % n;
        if (x === n - 1n) {
          composite = false;
          break;
        }
      }
      if (composite) return false;
    }
    return true;
  }

  function generatePrime(bits) {
    const highMask = 1n << BigInt(bits - 1);
    while (true) {
      // Garantiza bit más significativo (tamaño exacto) y paridad impar
      let candidate = randomBigInt(bits) | highMask | 1n;
      if (isProbablePrime(candidate, 16)) {
        return candidate;
      }
    }
  }

  /**
   * Genera un par de claves RSA (e = 65537n) con módulo n de longitud exacta `bits`.
   */
  function generateRSAKeyPair(bits) {
    const e = 65537n;
    const pBits = Math.floor(bits / 2);
    const qBits = bits - pBits;

    while (true) {
      const p = generatePrime(pBits);
      const q = generatePrime(qBits);
      if (p === q) continue;

      const n = p * q;
      if (n.toString(2).length !== bits) continue;

      const phi = (p - 1n) * (q - 1n);
      if (gcd(e, phi) !== 1n) continue;

      const d = modInverse(e, phi);
      return {
        bits: bits,
        pubKey: { e: e, n: n },
        privKey: { d: d, n: n }
      };
    }
  }

  /**
   * Cegamiento de Chaum: m' = m * r^(e_C) mod n_C
   */
  function blindMessage(msgBigInt, pubKeyC) {
    if (msgBigInt <= 0n || msgBigInt >= pubKeyC.n) {
      throw new Error('El mensaje debe satisfacer 0 < m < n_C para firma ciega');
    }
    while (true) {
      const r = randomBigIntRange(2n, pubKeyC.n - 2n);
      if (gcd(r, pubKeyC.n) !== 1n) continue;
      const rPowE = modPow(r, pubKeyC.e, pubKeyC.n);
      const blinded = (msgBigInt * rPowE) % pubKeyC.n;
      return { r: r, blinded: blinded };
    }
  }

  /**
   * Firma ciega por parte de C: s' = (m')^(d_C) mod n_C
   */
  function signBlind(blinded, privKeyC) {
    return modPow(blinded, privKeyC.d, privKeyC.n);
  }

  /**
   * Descegamiento del votante: s = s' * r^(-1) mod n_C
   */
  function unblindSignature(blindSig, r, pubKeyC) {
    const rInv = modInverse(r, pubKeyC.n);
    const signature = (blindSig * rInv) % pubKeyC.n;
    return { rInv: rInv, signature: signature };
  }

  /**
   * Verificación de firma ciega con K_C: comprueba s^(e_C) mod n_C === m
   */
  function verifyBlindSignature(msgBigInt, signature, pubKeyC) {
    if (typeof signature !== 'bigint' || signature <= 0n || signature >= pubKeyC.n) {
      return false;
    }
    return modPow(signature, pubKeyC.e, pubKeyC.n) === msgBigInt;
  }

  /**
   * Firma RSA estándar sobre un entero val < n: sig = val^d mod n
   */
  function signBigInt(val, privKey) {
    if (val < 0n || val >= privKey.n) {
      throw new Error('Valor fuera de rango para firma RSA (debe ser < n)');
    }
    return modPow(val, privKey.d, privKey.n);
  }

  /**
   * Verificación RSA estándar: sig^e mod n === val
   */
  function verifyBigInt(val, sig, pubKey) {
    if (typeof sig !== 'bigint' || sig < 0n || sig >= pubKey.n) {
      return false;
    }
    return modPow(sig, pubKey.e, pubKey.n) === val;
  }

  // --- SHA-256 (Web Crypto API + respaldo puro FIPS 180-4) ---

  const SHA256_K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function encodeUtf8Bytes(text) {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(text);
    }
    const str = unescape(encodeURIComponent(text));
    const out = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) {
      out[i] = str.charCodeAt(i);
    }
    return out;
  }

  function rotr(val, bits) {
    return (val >>> bits) | (val << (32 - bits));
  }

  function sha256FallbackHex(text) {
    const msg = encodeUtf8Bytes(text);
    const bitLen = msg.length * 8;
    const paddedLen = Math.ceil((msg.length + 9) / 64) * 64;
    const padded = new Uint8Array(paddedLen);
    padded.set(msg);
    padded[msg.length] = 0x80;

    const view = new DataView(padded.buffer);
    const highBits = Math.floor(bitLen / 0x100000000);
    const lowBits = bitLen >>> 0;
    view.setUint32(paddedLen - 8, highBits, false);
    view.setUint32(paddedLen - 4, lowBits, false);

    let h0 = 0x6a09e667;
    let h1 = 0xbb67ae85;
    let h2 = 0x3c6ef372;
    let h3 = 0xa54ff53a;
    let h4 = 0x510e527f;
    let h5 = 0x9b05688c;
    let h6 = 0x1f83d9ab;
    let h7 = 0x5be0cd19;

    const w = new Uint32Array(64);

    for (let offset = 0; offset < paddedLen; offset += 64) {
      for (let i = 0; i < 16; i++) {
        w[i] = view.getUint32(offset + i * 4, false);
      }
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }

      let a = h0;
      let b = h1;
      let c = h2;
      let d = h3;
      let e = h4;
      let f = h5;
      let g = h6;
      let h = h7;

      for (let i = 0; i < 64; i++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) >>> 0;

        h = g;
        g = f;
        f = e;
        e = (d + temp1) >>> 0;
        d = c;
        c = b;
        b = a;
        a = (temp1 + temp2) >>> 0;
      }

      h0 = (h0 + a) >>> 0;
      h1 = (h1 + b) >>> 0;
      h2 = (h2 + c) >>> 0;
      h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0;
      h5 = (h5 + f) >>> 0;
      h6 = (h6 + g) >>> 0;
      h7 = (h7 + h) >>> 0;
    }

    const words = [h0, h1, h2, h3, h4, h5, h6, h7];
    return words.map(function (word) {
      return word.toString(16).padStart(8, '0');
    }).join('');
  }

  async function sha256Hex(text) {
    const wc = getWebCrypto();
    if (wc && wc.subtle && typeof wc.subtle.digest === 'function') {
      try {
        const data = encodeUtf8Bytes(text);
        const digestBuffer = await wc.subtle.digest('SHA-256', data);
        const hashArray = Array.from(new Uint8Array(digestBuffer));
        return hashArray.map(function (b) {
          return b.toString(16).padStart(2, '0');
        }).join('');
      } catch (_err) {
        return sha256FallbackHex(text);
      }
    }
    return sha256FallbackHex(text);
  }

  function bigIntToHex(bi) {
    if (typeof bi !== 'bigint') return '';
    const hex = bi.toString(16);
    return hex.length % 2 === 1 ? '0' + hex : hex;
  }

  function shortHex(hex, head, tail) {
    const h = typeof head === 'number' ? head : 10;
    const t = typeof tail === 'number' ? tail : 8;
    if (!hex) return '';
    if (hex.length <= h + t + 3) return hex;
    return hex.slice(0, h) + '…' + hex.slice(-t);
  }

  function randomChallenge(bits) {
    const b = typeof bits === 'number' ? bits : 128;
    const highMask = 1n << BigInt(b - 1);
    return randomBigInt(b) | highMask | 1n;
  }

  const CryptoEngine = {
    randomBigInt: randomBigInt,
    randomBigIntRange: randomBigIntRange,
    modPow: modPow,
    gcd: gcd,
    modInverse: modInverse,
    isProbablePrime: isProbablePrime,
    generatePrime: generatePrime,
    generateRSAKeyPair: generateRSAKeyPair,
    blindMessage: blindMessage,
    signBlind: signBlind,
    unblindSignature: unblindSignature,
    verifyBlindSignature: verifyBlindSignature,
    signBigInt: signBigInt,
    verifyBigInt: verifyBigInt,
    sha256Hex: sha256Hex,
    sha256FallbackHex: sha256FallbackHex,
    bigIntToHex: bigIntToHex,
    shortHex: shortHex,
    randomChallenge: randomChallenge
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = CryptoEngine;
  }
  if (root) {
    root.CryptoEngine = CryptoEngine;
  }
})(typeof window !== 'undefined' ? window : globalThis);
