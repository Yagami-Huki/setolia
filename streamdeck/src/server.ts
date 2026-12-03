/** Settings of the "Next Song" action, edited in its property inspector. */
export type NextSongSettings = {
	/** Port of the SETOLIA HTTP server (the dock's "Server Port"). Empty or invalid: the default port. */
	port?: number | string;
};

// Same range and default as the SETOLIA OBS plugin (src/source/template_paths.hpp).
export const DEFAULT_PORT = 8080;
export const MIN_PORT = 1024;
export const MAX_PORT = 65535;

/** The configured port, or DEFAULT_PORT when it is missing or out of range. */
export function resolvePort(value: unknown): number {
	const port = typeof value === "number" ? value : Number(String(value ?? "").trim());
	if (String(value ?? "").trim() === "" || !Number.isInteger(port) || port < MIN_PORT || port > MAX_PORT) {
		return DEFAULT_PORT;
	}
	return port;
}

/** http://127.0.0.1:<port>/next for the given action settings. */
export function nextSongUrl(settings: NextSongSettings | undefined): string {
	return `http://127.0.0.1:${resolvePort(settings?.port)}/next`;
}
