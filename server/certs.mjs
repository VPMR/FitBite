/*
 * Local HTTPS for FitBite on your phone, with no extra software.
 *
 * Phones only allow installing a web app, offline mode and the camera on a secure (https) page.
 * The first time FitBite runs, it makes its own small certificate authority ("FitBite local CA")
 * and a certificate for this PC's Wi-Fi addresses, signed by it. You install the CA certificate on
 * your phone once (the phone setup page explains how); after that the phone trusts FitBite.
 *
 * Safety: the CA is limited by "name constraints" to private network addresses (192.168.x.x, 10.x.x.x,
 * 172.16-31.x.x, 127.x) and the names localhost and *.local. Even if its key leaked, it could not be
 * used to fake a real website such as your bank. The keys stay in the data/ folder on this PC.
 *
 * Everything below builds X.509 certificates by hand (DER encoding), using Node's own crypto.
 */
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync } from 'node:fs';

// ---------- Tiny DER encoder ----------
function len(n) {
  if (n < 0x80) return Buffer.from([n]);
  const b = [];
  while (n > 0) { b.unshift(n & 0xff); n >>= 8; }
  return Buffer.from([0x80 | b.length, ...b]);
}
const tlv = (tag, ...parts) => { const body = Buffer.concat(parts.map((p) => (Buffer.isBuffer(p) ? p : Buffer.from(p)))); return Buffer.concat([Buffer.from([tag]), len(body.length), body]); };
const seq = (...p) => tlv(0x30, ...p);
const set = (...p) => tlv(0x31, ...p);
const ctx = (n, ...p) => tlv(0xa0 + n, ...p); // explicit, constructed
const ctxPrim = (n, buf) => tlv(0x80 + n, buf); // implicit, primitive
const ctxCons = (n, ...p) => tlv(0xa0 + n, ...p); // implicit, constructed
const bool = (v) => tlv(0x01, Buffer.from([v ? 0xff : 0]));
const octet = (b) => tlv(0x04, b);
const bitString = (b) => tlv(0x03, Buffer.concat([Buffer.from([0]), b]));
const utf8 = (s) => tlv(0x0c, Buffer.from(s, 'utf8'));
function int(buf) {
  let b = Buffer.from(buf);
  while (b.length > 1 && b[0] === 0 && !(b[1] & 0x80)) b = b.subarray(1);
  if (b[0] & 0x80) b = Buffer.concat([Buffer.from([0]), b]);
  return tlv(0x02, b);
}
const smallInt = (n) => int(Buffer.from([n]));
function oid(str) {
  const p = str.split('.').map(Number);
  const out = [40 * p[0] + p[1]];
  for (const n of p.slice(2)) {
    const bytes = [n & 0x7f];
    let v = n >> 7;
    while (v > 0) { bytes.unshift((v & 0x7f) | 0x80); v >>= 7; }
    out.push(...bytes);
  }
  return tlv(0x06, Buffer.from(out));
}
function time(d) {
  // UTCTime up to 2049, GeneralizedTime after.
  const y = d.getUTCFullYear();
  const pad = (n) => String(n).padStart(2, '0');
  const rest = pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()) + 'Z';
  return y < 2050 ? tlv(0x17, Buffer.from(String(y).slice(2) + rest)) : tlv(0x18, Buffer.from(y + rest));
}
const name = (cn) => seq(set(seq(oid('2.5.4.10'), utf8('FitBite'))), set(seq(oid('2.5.4.3'), utf8(cn))));
const ext = (id, critical, value) => seq(oid(id), ...(critical ? [bool(true)] : []), octet(value));
function ipBytes(ip) {
  if (ip.includes(':')) {
    const [head, tail = ''] = ip.split('::');
    const h = head ? head.split(':') : [], t = tail ? tail.split(':') : [];
    const parts = h.concat(Array(8 - h.length - t.length).fill('0'), t);
    return Buffer.from(parts.flatMap((x) => { const n = parseInt(x || '0', 16); return [n >> 8, n & 0xff]; }));
  }
  return Buffer.from(ip.split('.').map(Number));
}
const ECDSA_SHA256 = seq(oid('1.2.840.10045.4.3.2'));

function keyId(pubDer) { return crypto.createHash('sha1').update(pubDer).digest(); }

function buildCert({ subjectCN, issuerCN, pubDer, signKey, issuerPubDer, days, extensions }) {
  const now = Date.now();
  const tbs = seq(
    ctx(0, smallInt(2)), // v3
    int(Buffer.concat([Buffer.from([0x01]), crypto.randomBytes(15)])),
    ECDSA_SHA256,
    name(issuerCN),
    seq(time(new Date(now - 3600 * 1000)), time(new Date(now + days * 86400 * 1000))),
    name(subjectCN),
    pubDer,
    ctx(3, seq(
      ext('2.5.29.14', false, octet(keyId(pubDer))), // subject key id
      ext('2.5.29.35', false, seq(ctxPrim(0, keyId(issuerPubDer)))), // authority key id
      ...extensions
    ))
  );
  const sig = crypto.sign('sha256', tbs, { key: signKey, dsaEncoding: 'der' });
  return seq(tbs, ECDSA_SHA256, bitString(sig));
}

const toPem = (der, label) => `-----BEGIN ${label}-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END ${label}-----\n`;

// Private ranges the CA may sign for (address + mask, 8 bytes each), and names.
const PERMITTED_IPS = [['10.0.0.0', '255.0.0.0'], ['172.16.0.0', '255.240.0.0'], ['192.168.0.0', '255.255.0.0'], ['127.0.0.0', '255.0.0.0'], ['169.254.0.0', '255.255.0.0']];
const PERMITTED_DNS = ['localhost', 'local'];

function makeCa() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const pubDer = publicKey.export({ type: 'spki', format: 'der' });
  const host = (os.hostname() || 'PC').slice(0, 30);
  const permitted = ctxCons(0,
    ...PERMITTED_IPS.map(([a, m]) => seq(ctxPrim(7, Buffer.concat([ipBytes(a), ipBytes(m)])))),
    ...PERMITTED_DNS.map((d) => seq(ctxPrim(2, Buffer.from(d)))));
  const der = buildCert({
    subjectCN: 'FitBite local CA (' + host + ')', issuerCN: 'FitBite local CA (' + host + ')',
    pubDer, signKey: privateKey, issuerPubDer: pubDer, days: 3650,
    extensions: [
      ext('2.5.29.19', true, seq(bool(true), smallInt(0))), // CA, path length 0
      ext('2.5.29.15', true, bitString(Buffer.from([0x06]))), // keyCertSign, cRLSign
      ext('2.5.29.30', true, seq(permitted)) // name constraints
    ]
  });
  return { der, keyPem: privateKey.export({ type: 'pkcs8', format: 'pem' }), cn: 'FitBite local CA (' + host + ')' };
}

function makeServerCert(ca, ips) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const pubDer = publicKey.export({ type: 'spki', format: 'der' });
  const caKey = crypto.createPrivateKey(ca.keyPem);
  const caPub = crypto.createPublicKey(caKey).export({ type: 'spki', format: 'der' });
  const san = seq(ctxPrim(2, Buffer.from('localhost')), ...ips.map((ip) => ctxPrim(7, ipBytes(ip))));
  const der = buildCert({
    subjectCN: 'FitBite on ' + (os.hostname() || 'this PC').slice(0, 30), issuerCN: ca.cn,
    pubDer, signKey: caKey, issuerPubDer: caPub, days: 397,
    extensions: [
      ext('2.5.29.19', true, seq()), // not a CA
      ext('2.5.29.15', true, bitString(Buffer.from([0x80]))), // digitalSignature
      ext('2.5.29.37', false, seq(oid('1.3.6.1.5.5.7.3.1'))), // server auth
      ext('2.5.29.17', false, san)
    ]
  });
  return { certPem: toPem(der, 'CERTIFICATE'), keyPem: privateKey.export({ type: 'pkcs8', format: 'pem' }) };
}

/** This PC's private IPv4 addresses that a phone on the same Wi-Fi can use, home networks first. */
export function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list || []) {
      if ((ni.family === 'IPv4' || ni.family === 4) && !ni.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ni.address)) out.push(ni.address);
    }
  }
  const rank = (a) => (a.startsWith('192.168.') ? 0 : a.startsWith('10.') ? 1 : 2);
  return [...new Set(out)].sort((a, b) => rank(a) - rank(b));
}

function writeAtomic(file, data) {
  writeFileSync(file + '.tmp', data, { mode: 0o600 });
  renameSync(file + '.tmp', file);
}

/**
 * Returns { key, cert, caDer, caPem, caName, fingerprint, ips } for the HTTPS server, making or
 * refreshing files in dataDir as needed: a new server certificate when this PC's addresses change
 * or it is within 30 days of expiry. The CA itself is kept, so the phone only installs it once.
 */
export function ensureCerts(dataDir, ips = lanAddresses()) {
  mkdirSync(dataDir, { recursive: true });
  const caCrt = path.join(dataDir, 'fitbite-ca.crt'), caKey = path.join(dataDir, 'fitbite-ca.key');
  const srvCrt = path.join(dataDir, 'server.crt'), srvKey = path.join(dataDir, 'server.key'), meta = path.join(dataDir, 'server.json');
  let ca;
  if (existsSync(caCrt) && existsSync(caKey)) {
    const der = readFileSync(caCrt);
    ca = { der, keyPem: readFileSync(caKey, 'utf8'), cn: new crypto.X509Certificate(der).subject.split('\n').find((l) => l.startsWith('CN=')).slice(3) };
  } else {
    ca = makeCa();
    writeAtomic(caKey, ca.keyPem);
    writeAtomic(caCrt, ca.der);
  }
  const want = ips.slice().sort().join(',');
  let fresh = false;
  try {
    const m = JSON.parse(readFileSync(meta, 'utf8'));
    const x = new crypto.X509Certificate(readFileSync(srvCrt));
    fresh = m.ips === want && new Date(x.validTo).getTime() - Date.now() > 30 * 86400 * 1000 && x.checkIssued(new crypto.X509Certificate(ca.der));
  } catch { fresh = false; }
  if (!fresh) {
    const s = makeServerCert(ca, ips);
    writeAtomic(srvKey, s.keyPem);
    writeAtomic(srvCrt, s.certPem);
    writeAtomic(meta, JSON.stringify({ ips: want, made: new Date().toISOString() }));
  }
  const caX = new crypto.X509Certificate(ca.der);
  return {
    key: readFileSync(srvKey, 'utf8'), cert: readFileSync(srvCrt, 'utf8'),
    caDer: ca.der, caPem: toPem(ca.der, 'CERTIFICATE'), caName: ca.cn,
    fingerprint: caX.fingerprint256, ips
  };
}
