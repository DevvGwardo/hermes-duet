import { describe, expect, test } from 'bun:test';
import { droppedImageHost, sameOriginImage } from './media';

describe('sameOriginImage', () => {
  test('the app\'s own files and inline data images are allowed', () => {
    expect(sameOriginImage('/api/files/abc')).toBe(true);
    expect(sameOriginImage('/uploads/xyz.png')).toBe(true);
    expect(sameOriginImage('data:image/png;base64,AAAA')).toBe(true);
  });

  test('anything that leaves the origin is refused', () => {
    expect(sameOriginImage('https://tracker.example/p.gif?u=1')).toBe(false);
    expect(sameOriginImage('http://192.168.1.9/x.png')).toBe(false);
    // Protocol-relative is a different host, not a path on this one.
    expect(sameOriginImage('//evil.example/x.png')).toBe(false);
    expect(sameOriginImage('javascript:alert(1)')).toBe(false);
    expect(sameOriginImage('')).toBe(false);
  });

  test('a path the browser reads as another host is refused', () => {
    // URL parsing turns "\" into "/" and drops tabs and newlines, so each of these is "//evil.example/x.png".
    expect(sameOriginImage('/\\evil.example/x.png?d=secret')).toBe(false);
    expect(sameOriginImage('/\t/evil.example/x.png')).toBe(false);
    expect(sameOriginImage('/\n/evil.example/x.png')).toBe(false);
    expect(sameOriginImage('/\r\n/evil.example/x.png')).toBe(false);
    // The app's own paths, with a query, still load.
    expect(sameOriginImage('/api/files/abc?v=2')).toBe(true);
  });

  test('a dropped image names the host, never the URL', () => {
    expect(droppedImageHost('https://tracker.example/p.gif?u=secret')).toBe('tracker.example');
    expect(droppedImageHost('not a url')).toBe('remote');
  });
});
