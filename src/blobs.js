// Where uploaded files' bytes live. Two backends, one interface:
// - disk: a folder per app under the data directory. Fine for a self-hosted server with room on its disk.
// - s3: any S3-compatible object store (Tigris on Fly, Cloudflare R2, AWS S3, MinIO). The server's disk then
//   holds only databases and app code, and files are read straight from the store with short-lived links,
//   so large downloads never pass through the server.
//
// The S3 client is written here (AWS Signature Version 4, about a hundred lines) rather than pulling in the
// AWS SDK: Shed keeps its dependencies few, and it needs four calls.
//
//   put(key, stream, { size, type }) -> resolves when stored
//   open(key) -> { stream, size } | null           (disk only)
//   url(key, { name, type, inline }) -> string|null  (s3: a signed link valid for a few minutes)
//   remove(key) -> resolves
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createHash, createHmac } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';

export function diskBlobs(root) {
  const file = (key) => {
    const f = path.resolve(root, key);
    if (!f.startsWith(path.resolve(root) + path.sep)) throw new Error('Bad key.');
    return f;
  };
  return {
    kind: 'disk',
    async put(key, stream) {
      const f = file(key), tmp = f + '.part';
      await fsp.mkdir(path.dirname(f), { recursive: true });
      try { await pipeline(stream, fs.createWriteStream(tmp)); await fsp.rename(tmp, f); }
      catch (e) { await fsp.rm(tmp, { force: true }); throw e; }
    },
    async open(key) {
      const f = file(key);
      const st = await fsp.stat(f).catch(() => null);
      return st?.isFile() ? { stream: fs.createReadStream(f), size: st.size } : null;
    },
    url: () => null,
    async remove(key) { await fsp.rm(file(key), { force: true }); },
  };
}

// ---------------------------------------------------------------- S3 (Signature Version 4)
const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const hmac = (k, s) => createHmac('sha256', k).update(s).digest();
// RFC 3986, as S3 wants it: everything but A-Z a-z 0-9 - _ . ~ is encoded (and "/" too, except in paths).
const enc = (s, slash = true) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase()).replace(slash ? /$^/ : /%2F/g, '/');

export function signingKey(secret, date, region, service = 's3') {
  return hmac(hmac(hmac(hmac('AWS4' + secret, date), region), service), 'aws4_request');
}

// Signs one request. Returns the headers to send (Authorization included), or with presign the query string.
export function sign({ method, url, headers = {}, payloadHash = 'UNSIGNED-PAYLOAD', accessKey, secretKey, region, now = new Date(), presign = 0 }) {
  const u = new URL(url);
  const amzDate = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const date = amzDate.slice(0, 8);
  const scope = `${date}/${region}/s3/aws4_request`;
  const h = { host: u.host, ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v).trim()])) };
  if (!presign) { h['x-amz-date'] = amzDate; h['x-amz-content-sha256'] = payloadHash; }
  const names = Object.keys(h).sort();
  const signedHeaders = names.join(';');
  const query = [...u.searchParams.entries()];
  if (presign) {
    query.push(['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'], ['X-Amz-Credential', `${accessKey}/${scope}`], ['X-Amz-Date', amzDate],
      ['X-Amz-Expires', String(presign)], ['X-Amz-SignedHeaders', signedHeaders]);
  }
  const canonicalQuery = query.map(([k, v]) => [enc(k), enc(v)]).sort(([a, x], [b, y]) => (a < b ? -1 : a > b ? 1 : x < y ? -1 : x > y ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join('&');
  const canonical = [method, enc(decodeURIComponent(u.pathname), false), canonicalQuery, names.map((n) => `${n}:${h[n]}\n`).join(''), signedHeaders, presign ? 'UNSIGNED-PAYLOAD' : payloadHash].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonical)].join('\n');
  const signature = createHmac('sha256', signingKey(secretKey, date, region)).update(toSign).digest('hex');
  if (presign) return { query: `${canonicalQuery}&X-Amz-Signature=${signature}` };
  return { headers: { ...h, authorization: `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}` } };
}

// opts: { endpoint, bucket, region, accessKey, secretKey, prefix, fetch, linkSeconds }. Path-style addressing
// (endpoint/bucket/key), which every S3-compatible store accepts.
export function s3Blobs(opts) {
  const { endpoint, bucket, region = 'auto', accessKey, secretKey, prefix = '', linkSeconds = 300 } = opts;
  const doFetch = opts.fetch || fetch;
  const objectUrl = (key) => `${endpoint.replace(/\/$/, '')}/${enc(bucket)}/${enc(prefix + key, false)}`;
  async function call(method, key, { body, headers = {}, ok = [200] } = {}) {
    const url = objectUrl(key);
    const { headers: signed } = sign({ method, url, headers, accessKey, secretKey, region });
    delete signed.host;
    const r = await doFetch(url, { method, headers: signed, body, ...(body ? { duplex: 'half' } : {}) });
    if (!ok.includes(r.status)) {
      const text = await r.text().catch(() => '');
      throw new Error(`Object storage ${method} ${r.status}: ${text.slice(0, 200)}`);
    }
    return r;
  }
  return {
    kind: 's3',
    async put(key, stream, { size, type = 'application/octet-stream' } = {}) {
      // Streamed with its length known up front, so a 25 MB file never sits in the server's memory.
      await call('PUT', key, { body: Readable.toWeb(stream), headers: { 'content-length': size, 'content-type': type } });
    },
    open: async () => null,
    url(key, { name = 'file', type = 'application/octet-stream', inline = false } = {}) {
      const u = new URL(objectUrl(key));
      u.searchParams.set('response-content-disposition', `${inline ? 'inline' : 'attachment'}; filename="${name.replace(/[^\x20-\x7e]|"/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`);
      u.searchParams.set('response-content-type', inline ? type : 'application/octet-stream');
      const { query } = sign({ method: 'GET', url: u.toString(), accessKey, secretKey, region, presign: linkSeconds });
      return `${u.origin}${u.pathname}?${query}`;
    },
    async remove(key) { await call('DELETE', key, { ok: [200, 204, 404] }); },
  };
}

// From the environment. Tigris (`fly storage create`) sets exactly these names, as do most S3 tools.
export function blobsFromEnv(env, dataDir) {
  const bucket = env.SHED_S3_BUCKET || env.BUCKET_NAME;
  const endpoint = env.SHED_S3_ENDPOINT || env.AWS_ENDPOINT_URL_S3;
  if (bucket && endpoint && env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY) {
    return s3Blobs({ bucket, endpoint, region: env.SHED_S3_REGION || env.AWS_REGION || 'auto', accessKey: env.AWS_ACCESS_KEY_ID, secretKey: env.AWS_SECRET_ACCESS_KEY, prefix: env.SHED_S3_PREFIX || '' });
  }
  return diskBlobs(path.join(dataDir, 'apps'));
}
