import { GamepadInfo } from './types';
import { parseSDLText } from './sdlParse';

/** This repository's own `src/db/`: the SDL DB already split by platform and parsed. */
const PLATFORM_DB_URL = 'https://raw.githubusercontent.com/Hocti/gamepad_standardizer/main/src/db/';
const PLATFORM_CACHE_KEY = 'gamepad_standardizer:platformdb:v1';
const SDL_CACHE_KEY = 'gamepad_standardizer:sdldb:v1';

export type DBConfig =
	| { mode: 'fetch'; url?: string; cacheKey?: string | false }
	| { mode: 'custom'; text: string }
	| { mode: 'loader'; load: (platform: string) => Promise<GamepadInfo[]> };

let config: DBConfig = { mode: 'fetch' };
let loaded: GamepadInfo[] | undefined;
let loading: Promise<GamepadInfo[]> | undefined;

/**
 * Choose where the SDL controller DB comes from. Resets any cached load so the
 * next {@link ensureDB} re-loads from the new source.
 * - `fetch` (default): download the current platform's JSON from GitHub, cached in localStorage.
 *   With `url`, download that SDL text file instead.
 * - `custom`: parse a caller-supplied SDL text blob.
 * - `loader`: the caller supplies the entries, e.g. an offline app importing the
 *   `gamepad_standardizer/db/<platform>.json` files it ships with. `platform` is
 *   {@link currentPlatform}'s answer.
 *
 * The package never imports those JSON files itself: a bundler would then ship every platform's
 * copy in every app.
 */
export function configureDB(cfg: DBConfig): void {
	config = cfg;
	loaded = undefined;
	loading = undefined;
}

/**
 * Detect the SDL platform string for the current environment.
 * Uses `navigator.userAgentData.platform` when available and falls back to the
 * deprecated `navigator.platform` (fix B17). Returns '' when unknown.
 */
export function currentPlatform(): string {
	const nav = typeof navigator !== 'undefined' ? navigator : undefined;
	if (!nav) return '';
	const userAgent = nav.userAgent ?? '';
	const platform =
		(nav as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ?? nav.platform ?? '';
	const macosPlatforms = ['Macintosh', 'MacIntel', 'MacPPC', 'Mac68K', 'macOS'];
	const windowsPlatforms = ['Win32', 'Win64', 'Windows', 'WinCE'];
	const iosPlatforms = ['iPhone', 'iPad', 'iPod'];

	if (macosPlatforms.indexOf(platform) !== -1) return 'Mac OS X';
	if (iosPlatforms.indexOf(platform) !== -1) return 'iOS';
	if (windowsPlatforms.indexOf(platform) !== -1) return 'Windows';
	if (/Android/.test(userAgent)) return 'Android';
	if (/Linux/.test(platform)) return 'Linux';
	return '';
}

const PLATFORM_FILES: Record<string, string> = {
	Windows: 'windows.json',
	'Mac OS X': 'macos.json',
	Linux: 'linux.json',
	Android: 'android.json',
	iOS: 'ios.json',
};

async function fetchText(url: string, cacheKey: string | null): Promise<string> {
	if (cacheKey) {
		try {
			const cached = localStorage.getItem(cacheKey);
			if (cached) return cached;
		} catch {
			/* storage is blocked in some private modes */
		}
	}
	const response = await fetch(url);
	if (!response.ok) throw new Error(`[gamepad_standardizer] ${url} answered ${response.status}`);
	const text = await response.text();
	if (cacheKey) {
		try {
			localStorage.setItem(cacheKey, text);
		} catch {
			/* over quota: the next visit downloads it again */
		}
	}
	return text;
}

async function load(): Promise<GamepadInfo[]> {
	const platform = currentPlatform();
	if (config.mode === 'custom') return parseSDLText(config.text, platform || undefined);
	if (config.mode === 'loader') return config.load(platform);

	if (config.url) {
		const cacheKey = config.cacheKey === false ? null : (config.cacheKey ?? SDL_CACHE_KEY);
		return parseSDLText(await fetchText(config.url, cacheKey), platform || undefined);
	}
	const file = PLATFORM_FILES[platform] ?? PLATFORM_FILES.Windows;
	const cacheKey = config.cacheKey === false ? null : `${config.cacheKey ?? PLATFORM_CACHE_KEY}:${file}`;
	return JSON.parse(await fetchText(PLATFORM_DB_URL + file, cacheKey)) as GamepadInfo[];
}

/**
 * Load (once) and return the SDL controller DB for the current platform.
 * Idempotent — concurrent callers share the same in-flight promise and result.
 *
 * IMPORTANT (lazy contract): this must only be triggered when a **non-standard**
 * controller is encountered. Standard / xinput controllers must never cause a DB
 * load. See getGamepadInfo.
 */
export async function ensureDB(): Promise<GamepadInfo[]> {
	if (loaded) return loaded;
	// A failed download is forgotten, so the next non-standard pad tries again.
	loading ??= load()
		.then((r) => (loaded = r))
		.finally(() => (loading = undefined));
	return loading;
}
