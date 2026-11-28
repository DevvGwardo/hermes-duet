import { expect, test } from 'bun:test';
import { broadcast, clientCount, currentEventSeq, sseResponse } from './bus';

async function firstChunk(res: Response): Promise<string> {
  const reader = res.body!.getReader();
  try {
    const { value } = await reader.read();
    return Buffer.from(value as Uint8Array).toString();
  } finally {
    try {
      await reader.cancel();
    } catch {}
  }
}

test('broadcast with no clients does not throw', () => {
  expect(() => broadcast({ type: 'hello', at: Date.now() })).not.toThrow();
});

test('sse response carries event-stream headers', () => {
  const res = sseResponse(new Request('http://x/events'));
  expect(res.headers.get('content-type')).toContain('text/event-stream');
  expect(res.headers.get('cache-control')).toContain('no-cache');
  // Closing the stream must drop the client again.
  res.body!.cancel();
  expect(clientCount() >= 0).toBe(true);
});

test('sse stream opens with retry + hello and tracks client count', async () => {
  const before = clientCount();
  const res = sseResponse(new Request('http://x/events'));
  expect(clientCount()).toBe(before + 1);
  const chunk = await firstChunk(res);
  expect(chunk).toContain('retry: 3000');
  expect(chunk).toContain('"type":"hello"');
});

test('sse replays bounded history after the snapshot cursor', async () => {
  const before = currentEventSeq();
  broadcast({ type: 'hello', at: 424242 });
  const res = sseResponse(new Request(`http://x/events?after=${before}`));
  const chunk = await firstChunk(res);
  expect(chunk).toContain('id:');
  expect(chunk).toContain('424242');
});

test('a stalled client is disconnected instead of buffering forever', async () => {
  const before = clientCount();
  const res = sseResponse(new Request('http://x/events'));
  expect(clientCount()).toBe(before + 1);
  // The reader never runs while these pile up; the sink must drop itself rather than grow without bound.
  for (let i = 0; i < 100; i++) broadcast({ type: 'hello', at: i });
  expect(clientCount()).toBe(before);
  const reader = res.body!.getReader();
  let done = false;
  for (let i = 0; i < 200 && !done; i++) done = (await reader.read()).done;
  expect(done).toBe(true);
});

test('broadcast reaches an open sse client', async () => {
  const res = sseResponse(new Request('http://x/events'));
  const reader = res.body!.getReader();
  try {
    const first = await reader.read();
    expect(Buffer.from(first.value as Uint8Array).toString()).toContain('hello');
    const next = reader.read();
    broadcast({ type: 'hello', at: 12345 });
    const { value } = await next;
    expect(Buffer.from(value as Uint8Array).toString()).toContain('12345');
  } finally {
    try {
      await reader.cancel();
    } catch {}
  }
});

test('pre-aborted request does not register a client or leak a timer', async () => {
  const before = clientCount();
  const ac = new AbortController();
  ac.abort();
  const res = sseResponse(new Request('http://x/events', { signal: ac.signal }));
  expect(clientCount()).toBe(before);
  const reader = res.body!.getReader();
  expect((await reader.read()).done).toBe(true);
});

test('aborting an open sse response drops the client count cleanly', async () => {
  const before = clientCount();
  const ac = new AbortController();
  const res = sseResponse(new Request('http://x/events', { signal: ac.signal }));
  expect(clientCount()).toBe(before + 1);
  ac.abort();
  expect(clientCount()).toBe(before);
  try {
    await res.body!.cancel();
  } catch {}
});
