import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:https';
import { basename, join } from 'node:path';

const [artifacts, tlsKey] = process.argv.slice(2);
if (!artifacts || !tlsKey) {
  throw new Error(
    'Expected the QA artifact directory and disposable TLS leaf key path',
  );
}

const origin = 'https://xl-billing-updater-qa.test';
const channel = 'isolated-qa';
const feed = readFileSync(join(artifacts, 'feed.json'));
const offer = JSON.parse(feed);
const installerUrl = new URL(offer.url);
const expectedPath = `/releases/${offer.version}/${basename(installerUrl.pathname)}`;
if (
  installerUrl.href !== `${origin}${expectedPath}` ||
  !/^[\w.-]+-setup\.exe$/.test(basename(expectedPath))
) {
  throw new Error('Unexpected QA installer URL');
}

const installer = readFileSync(join(artifacts, basename(expectedPath)));
const tampered = Buffer.from(installer);
tampered[Math.floor(tampered.length / 2)] ^= 1;
const descriptorSha256 = createHash('sha256')
  .update(Buffer.from(offer.descriptorBase64, 'base64'))
  .digest('hex');
const nonces = new Set();
let downloads = 0;

function respond(response, status, body = '') {
  response.writeHead(status, {
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  response.end(body);
}

const server = createServer(
  {
    key: readFileSync(tlsKey),
    cert: readFileSync(join(artifacts, 'https-leaf.pem')),
  },
  (request, response) => {
    const url = new URL(request.url, origin);
    if (
      request.method !== 'GET' ||
      request.headers.host !== new URL(origin).host ||
      request.headers['cache-control'] !== 'no-cache, no-store' ||
      request.headers['accept-encoding'] !== 'identity' ||
      url.origin !== origin
    ) {
      return respond(response, 400);
    }
    switch (url.pathname) {
      case '/update-feed/v1':
        if (url.search !== '?channel=isolated-qa&installedVersion=0.1.13') {
          return respond(response, 400);
        }
        process.stdout.write('feed\n');
        return respond(response, 200, feed);
      case '/update-control/v1': {
        const nonce = url.searchParams.get('nonce');
        if (
          url.searchParams.get('channel') !== channel ||
          url.searchParams.size !== 2 ||
          !/^[a-f0-9-]{36}$/.test(nonce) ||
          nonces.has(nonce)
        ) {
          return respond(response, 400);
        }
        nonces.add(nonce);
        const revoked = nonces.size === 2;
        process.stdout.write(
          revoked ? 'control revoked\n' : 'control approved\n',
        );
        return respond(
          response,
          200,
          JSON.stringify({
            format: 'xl-billing-update-control/v1',
            nonce,
            channel,
            version: offer.version,
            descriptorSha256,
            paused: false,
            revoked,
          }),
        );
      }
      case expectedPath: {
        if (
          url.search ||
          !(
            (nonces.size === 1 && downloads === 0) ||
            (nonces.size === 3 && downloads === 1)
          )
        ) {
          return respond(response, 400);
        }
        downloads += 1;
        const exact = downloads === 1;
        process.stdout.write(exact ? 'package exact\n' : 'package tampered\n');
        return respond(response, 200, exact ? installer : tampered);
      }
      default:
        return respond(response, 404);
    }
  },
);

server.on('tlsClientError', (error) =>
  process.stderr.write(`${error.code ?? error.message}\n`),
);
server.listen(0, '127.0.0.1', () =>
  process.stdout.write(`port ${server.address().port}\n`),
);
setTimeout(() => server.close(), 120_000).unref();
