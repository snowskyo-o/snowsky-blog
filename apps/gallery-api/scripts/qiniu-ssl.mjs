import crypto from 'node:crypto';
import fs from 'node:fs';
import tls from 'node:tls';

export function urlSafeBase64(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

export function createQBoxToken(accessKey, secretKey, requestPathWithQuery) {
  const digest = crypto
    .createHmac('sha1', secretKey)
    .update(`${requestPathWithQuery}\n`)
    .digest();
  return `QBox ${accessKey}:${urlSafeBase64(digest)}`;
}

export function daysUntilCertExpiry(host, port = 443, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host, port, servername: host }, () => {
      try {
        const cert = socket.getPeerCertificate();
        socket.end();
        if (!cert?.valid_to) {
          reject(new Error(`Unable to read peer certificate for ${host}`));
          return;
        }
        const expiresAt = new Date(cert.valid_to).getTime();
        const daysLeft = (expiresAt - Date.now()) / 86400000;
        resolve({ daysLeft, validTo: cert.valid_to, subject: cert.subject?.CN || host });
      } catch (error) {
        socket.destroy();
        reject(error);
      }
    });
    socket.setTimeout(timeoutMs, () => {
      socket.destroy(new Error(`TLS connection timed out for ${host}`));
    });
    socket.on('error', reject);
  });
}

async function qiniuRequest(accessKey, secretKey, method, path, body) {
  const token = createQBoxToken(accessKey, secretKey, path);
  const response = await fetch(`https://api.qiniu.com${path}`, {
    method,
    headers: {
      Authorization: token,
      'Content-Type': 'application/json'
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  let parsed = {};
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { raw: text };
  }
  if (!response.ok) {
    throw new Error(`Qiniu API ${method} ${path} failed (${response.status}): ${JSON.stringify(parsed)}`);
  }
  return parsed;
}

export async function uploadAndBindQiniuCert({ accessKey, secretKey, domain, certPath, keyPath }) {
  const ca = fs.readFileSync(certPath, 'utf8').trim();
  const pri = fs.readFileSync(keyPath, 'utf8').trim();
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const certName = `${domain}-${stamp}`;

  const uploaded = await qiniuRequest(accessKey, secretKey, 'POST', '/sslcert', {
    name: certName,
    common_name: domain,
    pri,
    ca
  });
  if (!uploaded?.certID) {
    throw new Error(`Qiniu /sslcert did not return certID: ${JSON.stringify(uploaded)}`);
  }

  await qiniuRequest(accessKey, secretKey, 'PUT', `/domain/${domain}/httpsconf`, {
    certId: uploaded.certID,
    forceHttps: true,
    http2Enable: true
  });

  return { certId: uploaded.certID, certName };
}

async function main() {
  const command = process.argv[2];
  const domain = process.env.QINIU_CERT_DOMAIN || 'img.158468.xyz';

  if (command === 'check') {
    const threshold = Number(process.env.RENEW_THRESHOLD_DAYS || 30);
    const force = process.env.FORCE_RENEW === 'true';
    const info = await daysUntilCertExpiry(domain);
    const shouldRenew = force || info.daysLeft <= threshold;
    console.log(
      `[ssl-check] domain=${domain} validTo="${info.validTo}" daysLeft=${info.daysLeft.toFixed(1)} force=${force} shouldRenew=${shouldRenew}`
    );
    if (process.env.GITHUB_OUTPUT) {
      fs.appendFileSync(process.env.GITHUB_OUTPUT, `should_renew=${shouldRenew}\n`);
    }
    return;
  }

  if (command === 'deploy') {
    const accessKey = process.env.QINIU_ACCESS_KEY;
    const secretKey = process.env.QINIU_SECRET_KEY;
    const certPath = process.env.CERT_FULLCHAIN_PATH;
    const keyPath = process.env.CERT_KEY_PATH;
    if (!accessKey || !secretKey || !certPath || !keyPath) {
      throw new Error('Missing required env vars: QINIU_ACCESS_KEY, QINIU_SECRET_KEY, CERT_FULLCHAIN_PATH, CERT_KEY_PATH');
    }
    const result = await uploadAndBindQiniuCert({ accessKey, secretKey, domain, certPath, keyPath });
    console.log(`[ssl-deploy] bound certId=${result.certId} (${result.certName}) to ${domain}`);
    return;
  }

  throw new Error('Usage: node qiniu-ssl.mjs <check|deploy>');
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('qiniu-ssl.mjs')) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
