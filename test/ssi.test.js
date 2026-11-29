const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');

const ssi = require('../api/ssi');
const timeHandler = require('../api/time');
const yearHandler = require('../api/year');

function createMockResponse() {
  const chunks = [];
  let ended = false;
  return {
    get body() {
      return chunks.join('');
    },
    get ended() {
      return ended;
    },
    write(chunk) {
      chunks.push(String(chunk));
    },
    send(chunk) {
      chunks.push(String(chunk));
      ended = true;
    },
    end() {
      ended = true;
    },
  };
}

test('api/time.js returns a valid date string', () => {
  const res = createMockResponse();
  timeHandler({}, res);
  assert.equal(res.ended, true);
  assert.ok(!Number.isNaN(Date.parse(res.body)));
});

test('api/year.js returns the current four-digit year', () => {
  const res = createMockResponse();
  yearHandler({}, res);
  assert.equal(res.ended, true);
  assert.equal(res.body, String(new Date().getFullYear()));
});

test('api/ssi.js expands file includes', async () => {
  const originalCwd = process.cwd();
  process.chdir(path.resolve(__dirname, '..'));
  try {
    const res = createMockResponse();
    await ssi(
      {
        query: { path: 'file.html' },
        headers: { 'x-forwarded-host': 'localhost', 'x-forwarded-proto': 'http' },
      },
      res,
    );
    assert.equal(res.ended, true);
    assert.match(res.body, /HELLO from test\.txt/);
    assert.match(res.body, /Simulates.*mod_include/);
  } finally {
    process.chdir(originalCwd);
  }
});

test('api/ssi.js expands virtual includes over HTTP', async () => {
  const server = http.createServer((req, res) => {
    if (req.url === '/api/time.js') {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('MOCK_TIME_VALUE');
      return;
    }
    res.writeHead(404);
    res.end('Not found');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  const originalCwd = process.cwd();
  process.chdir(path.resolve(__dirname, '..'));
  try {
    const { port } = server.address();
    const res = createMockResponse();
    await ssi(
      {
        query: { path: 'virtual.html' },
        headers: {
          'x-forwarded-host': `127.0.0.1:${port}`,
          'x-forwarded-proto': 'http',
        },
      },
      res,
    );
    assert.equal(res.ended, true);
    assert.match(res.body, /MOCK_TIME_VALUE/);
  } finally {
    process.chdir(originalCwd);
    await new Promise((resolve) => server.close(resolve));
  }
});

test('api/ssi.js returns 404 message when included file is missing', async () => {
  const originalCwd = process.cwd();
  process.chdir(path.resolve(__dirname, '..'));
  try {
    const res = createMockResponse();
    await ssi(
      {
        query: { path: 'does-not-exist.html' },
        headers: { 'x-forwarded-host': 'localhost', 'x-forwarded-proto': 'http' },
      },
      res,
    );
    assert.equal(res.ended, true);
    assert.match(res.body, /^404/);
  } finally {
    process.chdir(originalCwd);
  }
});
