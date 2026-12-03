// End-to-end test of the built plugin (com.logicboxworks.setolia.sdPlugin/bin/plugin.js).
// Plays the part of Stream Deck: starts the plugin with the arguments Stream Deck passes, sends events over
// WebSocket and checks what reaches a stand-in SETOLIA server. Catches runtime problems that type checks and
// manifest validation miss, e.g. an SDK that refuses to start with the manifest's Software.MinimumVersion.
//
// Run `npm run build` first, then `npm run test:e2e`.
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

import { WebSocketServer, type WebSocket } from "ws";

const sdPlugin = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../com.logicboxworks.setolia.sdPlugin");
const manifest = JSON.parse(readFileSync(path.join(sdPlugin, "manifest.json"), "utf8"));
const actionUUID: string = manifest.Actions[0].UUID;

// Stream Deck version reported to the plugin: the minimum the manifest allows, so the test fails when the SDK
// needs a newer Stream Deck than the manifest declares.
const streamDeckVersion = `${manifest.Software.MinimumVersion}.0.0`;

type Message = { event: string; context?: string; [key: string]: unknown };

let setolia: http.Server;
let setoliaPort = 0;
let closedPort = 0;
const nextRequests: http.IncomingHttpHeaders[] = [];

let streamDeck: WebSocketServer;
let socket: WebSocket | undefined;
const messages: Message[] = [];
let plugin: ChildProcess;
let pluginExit: number | null = null;
let pluginStderr = "";

function listen(server: http.Server | WebSocketServer): Promise<number> {
	return new Promise((resolve) => {
		const done = () => resolve((server.address() as AddressInfo).port);
		if (server instanceof http.Server) {
			server.listen(0, "127.0.0.1", done);
		} else {
			server.once("listening", done);
		}
	});
}

async function waitFor<T>(what: string, check: () => T | undefined, timeoutMs = 5000): Promise<T> {
	const deadline = Date.now() + timeoutMs;
	for (;;) {
		const value = check();
		if (value !== undefined) {
			return value;
		}
		if (pluginExit !== null) {
			assert.fail(`plugin exited (${pluginExit}) while waiting for ${what}\n${pluginStderr}${pluginLog()}`);
		}
		if (Date.now() > deadline) {
			assert.fail(`timed out waiting for ${what}\n${pluginLog()}`);
		}
		await new Promise((r) => setTimeout(r, 20));
	}
}

function pluginLog(): string {
	const log = path.join(sdPlugin, "logs", "com.logicboxworks.setolia.0.log");
	return existsSync(log) ? `\nplugin log:\n${readFileSync(log, "utf8")}` : "";
}

function send(message: object): void {
	assert.ok(socket, "plugin is not connected");
	socket.send(JSON.stringify(message));
}

function keyEvent(event: "willAppear" | "keyDown", context: string, settings: object): object {
	return {
		action: actionUUID,
		event,
		context,
		device: "device-1",
		payload: { controller: "Keypad", coordinates: { column: 0, row: 0 }, isInMultiAction: false, settings },
	};
}

before(async () => {
	assert.ok(existsSync(path.join(sdPlugin, "bin", "plugin.js")), "build the plugin first (npm run build)");

	setolia = http.createServer((req, res) => {
		if (req.method === "POST" && req.url === "/next") {
			nextRequests.push(req.headers);
		}
		res.end("OK");
	});
	setoliaPort = await listen(setolia);

	// A port with nothing listening: bind, read the port, close.
	const probe = http.createServer();
	closedPort = await listen(probe);
	await new Promise((r) => probe.close(r));

	streamDeck = new WebSocketServer({ host: "127.0.0.1", port: 0 });
	const streamDeckPort = await listen(streamDeck);
	streamDeck.on("connection", (ws) => {
		socket = ws;
		ws.on("message", (data) => messages.push(JSON.parse(data.toString())));
	});

	const info = {
		application: { font: "", language: "ja", platform: "windows", platformVersion: "10.0.26200", version: streamDeckVersion },
		plugin: { uuid: manifest.UUID, version: manifest.Version },
		devicePixelRatio: 2,
		colors: {},
		devices: [{ id: "device-1", name: "Stream Deck", size: { columns: 5, rows: 3 }, type: 0 }],
	};
	plugin = spawn(
		process.execPath,
		["bin/plugin.js", "-port", String(streamDeckPort), "-pluginUUID", manifest.UUID, "-registerEvent", "registerPlugin", "-info", JSON.stringify(info)],
		{ cwd: sdPlugin },
	);
	plugin.stderr?.on("data", (d) => (pluginStderr += d));
	plugin.on("exit", (code) => (pluginExit = code ?? -1));
});

after(async () => {
	plugin?.kill();
	streamDeck?.close();
	await new Promise((r) => setolia?.close(r));
});

test("starts and registers with Stream Deck", async () => {
	const registration = await waitFor("registerPlugin", () => messages.find((m) => m.event === "registerPlugin"));
	assert.equal(registration.uuid, manifest.UUID);
});

test("Next Song posts /next to the configured port without an Origin header", async () => {
	send(keyEvent("willAppear", "key-ok", { port: setoliaPort }));
	send(keyEvent("keyDown", "key-ok", { port: setoliaPort }));

	const headers = await waitFor("POST /next", () => nextRequests.at(0));
	// No Origin: accepted even when SETOLIA rejects next-song requests from web pages.
	assert.equal(headers.origin, undefined);

	await new Promise((r) => setTimeout(r, 300));
	assert.equal(messages.filter((m) => m.event === "showAlert" && m.context === "key-ok").length, 0);
});

test("Next Song shows the alert when SETOLIA cannot be reached", async () => {
	send(keyEvent("willAppear", "key-down", { port: closedPort }));
	send(keyEvent("keyDown", "key-down", { port: closedPort }));

	await waitFor("showAlert", () => messages.find((m) => m.event === "showAlert" && m.context === "key-down"));
});

test("keeps running", () => {
	assert.equal(pluginExit, null, `plugin exited\n${pluginStderr}${pluginLog()}`);
});
