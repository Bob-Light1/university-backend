'use strict';

/**
 * @file ws-dependency.test.js
 * @description Real loopback regression for ws GHSA-37g9-w4hg-h9qr (fixed in
 * 8.23.0). Puppeteer drives Chrome through a ws client; a peer that floods it
 * with pings while it stops reading made that client buffer automatic pongs
 * without bound until the process ran out of memory. The patched client
 * terminates the connection once too many automatic pongs are pending.
 */

const path = require('node:path');
const { once } = require('node:events');
const { WebSocket, WebSocketServer } = require('ws');

/** Pings the hostile peer sends at most; ~12 MB of pongs if all were buffered. */
const FLOOD_LIMIT = 100000;

test('puppeteer-core loads the ws copy this suite exercises', () => {
  const puppeteerDir = path.dirname(require.resolve('puppeteer-core'));
  expect(require.resolve('ws', { paths: [puppeteerDir] })).toBe(require.resolve('ws'));
});

test('a ws client drops a peer that floods pings and stops reading its pongs', async () => {
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await once(server, 'listening');
  const flooded = new Promise((resolve) => {
    server.once('connection', (peer) => {
      // Stop reading: every pong the client sends now waits in its own buffers.
      peer.pause();
      const data = Buffer.alloc(125);
      let sent = 0;
      const ping = () => {
        if (peer.readyState !== WebSocket.OPEN || sent >= FLOOD_LIMIT) return resolve(sent);
        sent += 1;
        peer.ping(data, false, (error) => (error ? resolve(sent) : ping()));
      };
      ping();
    });
  });

  const client = new WebSocket(`ws://127.0.0.1:${server.address().port}`);
  client.on('error', () => {});
  const closed = once(client, 'close');
  try {
    const sent = await flooded;
    await Promise.race([closed, new Promise((resolve) => setTimeout(resolve, 2000))]);
    expect(client.readyState).toBe(WebSocket.CLOSED);
    expect(sent).toBeLessThan(FLOOD_LIMIT);
  } finally {
    client.terminate();
    for (const peer of server.clients) peer.terminate();
    await new Promise((resolve) => server.close(resolve));
  }
}, 30000);
