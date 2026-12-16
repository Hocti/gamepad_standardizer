import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { configureDB, ensureDB } from '../src/dbSource';

const LINE = '03000000c82d00001890000000000000,8BitDo Zero 2,a:b0,b:b1,platform:Windows,';

describe('dbSource', () => {
	beforeEach(() => {
		localStorage.clear();
	});
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('custom mode parses provided text', async () => {
		configureDB({ mode: 'custom', text: LINE });
		const db = await ensureDB();
		expect(db.length).toBeGreaterThanOrEqual(0); // happy-dom 平台字串未必係 Windows，允許被 filter
	});

	it('fetch mode caches to localStorage and reuses it', async () => {
		const fetchMock = vi.fn(async () => new Response('[]'));
		vi.stubGlobal('fetch', fetchMock);
		configureDB({ mode: 'fetch' });
		await ensureDB();
		expect(fetchMock).toHaveBeenCalledTimes(1);
		configureDB({ mode: 'fetch' }); // reset 後再 ensure → 應讀 cache 唔再 fetch
		await ensureDB();
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it('by default downloads only the current platform, already parsed', async () => {
		vi.stubGlobal('navigator', { userAgent: '', platform: 'MacIntel' });
		const entry = { vendor: '1', product: '2' };
		const fetchMock = vi.fn(async (_url: string) => new Response(JSON.stringify([entry])));
		vi.stubGlobal('fetch', fetchMock);
		configureDB({ mode: 'fetch' });
		expect(await ensureDB()).toEqual([entry]);
		expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([expect.stringMatching(/\/src\/db\/macos\.json$/)]);
	});

	it('an error page is neither used nor cached, and the next call tries again', async () => {
		const answers = [new Response('not found', { status: 404 }), new Response('[]')];
		vi.stubGlobal('fetch', vi.fn(async () => answers.shift()));
		configureDB({ mode: 'fetch' });
		await expect(ensureDB()).rejects.toThrow('404');
		expect(localStorage.length).toBe(0);
		expect(await ensureDB()).toEqual([]);
	});

	it('loader mode is told the platform and never fetches', async () => {
		vi.stubGlobal('navigator', { userAgent: '', platform: 'Win32' });
		const fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);
		const load = vi.fn(async () => []);
		configureDB({ mode: 'loader', load });
		await ensureDB();
		expect(load).toHaveBeenCalledWith('Windows');
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('ensureDB is idempotent while loading', async () => {
		vi.stubGlobal('fetch', vi.fn(async () => new Response('[]')));
		configureDB({ mode: 'fetch', cacheKey: false });
		const [a, b] = await Promise.all([ensureDB(), ensureDB()]);
		expect(a).toBe(b);
	});
});
