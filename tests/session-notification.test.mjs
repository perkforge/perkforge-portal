import test from 'node:test';
import assert from 'node:assert/strict';
import { createSignOutChannel } from '../janus-runtime/sign-out.mjs';

function browser() {
 const peers = new Set();
 const messages = [];
 class Channel extends EventTarget {
  constructor(name) { super(); this.name = name; peers.add(this); }
  postMessage(data) { messages.push(data); for (const peer of peers) if (peer !== this && peer.name === this.name) peer.dispatchEvent(new MessageEvent('message', {data})); }
  close() { peers.delete(this); }
 }
 return { BroadcastChannel: Channel, messages };
}

test('explicit sign-out sends only a fixed notification to another tab', () => {
 const env = browser(); let received = 0;
 const root = createSignOutChannel(() => assert.fail('sender notified itself'), env);
 const janus = createSignOutChannel(() => received++, env);
 root.notify();
 assert.equal(received, 1);
 assert.deepEqual(env.messages, ['signed-out']);
 janus.close(); root.notify();
 assert.equal(received, 1);
 root.close();
});

test('unavailable notification transport does not prevent local sign-out', () => {
 const channel = createSignOutChannel(() => {}, {});
 assert.doesNotThrow(() => { channel.notify(); channel.close(); });
});
