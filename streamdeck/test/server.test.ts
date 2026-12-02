// Run with `npm test` (Node.js 22.18+ / 24: runs TypeScript directly).
import assert from "node:assert/strict";
import { test } from "node:test";

import { DEFAULT_PORT, nextSongUrl, resolvePort } from "../src/server.ts";

test("missing or empty port uses the default", () => {
	assert.equal(resolvePort(undefined), DEFAULT_PORT);
	assert.equal(resolvePort(null), DEFAULT_PORT);
	assert.equal(resolvePort(""), DEFAULT_PORT);
	assert.equal(resolvePort("  "), DEFAULT_PORT);
	assert.equal(nextSongUrl(undefined), "http://127.0.0.1:8080/next");
	assert.equal(nextSongUrl({}), "http://127.0.0.1:8080/next");
});

test("valid ports are used as numbers or strings", () => {
	assert.equal(resolvePort(18080), 18080);
	assert.equal(resolvePort("9000"), 9000);
	assert.equal(resolvePort(" 1024 "), 1024);
	assert.equal(resolvePort(65535), 65535);
	assert.equal(nextSongUrl({ port: 18080 }), "http://127.0.0.1:18080/next");
});

test("out-of-range or malformed ports fall back to the default", () => {
	assert.equal(resolvePort(1023), DEFAULT_PORT);
	assert.equal(resolvePort(65536), DEFAULT_PORT);
	assert.equal(resolvePort(80.5), DEFAULT_PORT);
	assert.equal(resolvePort("abc"), DEFAULT_PORT);
	assert.equal(resolvePort("8080x"), DEFAULT_PORT);
});
