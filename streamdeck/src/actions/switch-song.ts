import streamDeck, { action, KeyDownEvent, SingletonAction } from "@elgato/streamdeck";

import { nextSongUrl, type NextSongSettings } from "../server";

// How long to wait for the SETOLIA server before reporting a failure on the key.
const REQUEST_TIMEOUT_MS = 3000;

/**
 * "Next Song": POST /next to the SETOLIA HTTP server in OBS (same as the dock's "Next Song" button).
 *
 * The port comes from the action's settings (property inspector), so it can follow a port changed in the
 * SETOLIA dock (1.3.0 and later). Node's fetch sends no Origin header, so the request is also accepted when
 * "Reject next-song requests from browsers (web pages)" is enabled in SETOLIA.
 */
@action({ UUID: "com.logicboxworks.setolia.next" })
export class NextSong extends SingletonAction<NextSongSettings> {
	override async onKeyDown(ev: KeyDownEvent<NextSongSettings>): Promise<void> {
		const url = nextSongUrl(ev.payload.settings);
		try {
			const response = await fetch(url, { method: "POST", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
			if (!response.ok) {
				streamDeck.logger.warn(`POST ${url} returned ${response.status}`);
				await ev.action.showAlert();
			}
		} catch (error) {
			// OBS not running, SETOLIA not loaded, or a different port.
			streamDeck.logger.warn(`POST ${url} failed: ${error instanceof Error ? error.message : String(error)}`);
			await ev.action.showAlert();
		}
	}
}
