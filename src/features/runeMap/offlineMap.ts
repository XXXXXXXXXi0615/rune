import { addProtocol } from 'maplibre-gl';
import type { PMTiles, Source } from 'pmtiles';

export const offlineSettingsKey = 'rune.mapOffline.v1';
export const offlineCacheName = 'lunartide-map-offline-v1';
export const offlineRegistryPath = '/offline-map/registry.json';
const offlineAssetProtocol = 'rune-offline-map';
const offlineArchiveProtocol = 'pmtiles';
const assetRoot = '/offline-map/';

type OfflineSettings = { version: 1; enabled: boolean; regionId: string | null };
export type OfflineAsset = { path: string; bytes: number; sha256: string };
export type OfflineRegion = {
  id: string;
  name: string;
  description: string;
  assetVersion: string;
  dataset: string;
  licence: string;
  bbox: [number, number, number, number];
  center: [number, number];
  minZoom: number;
  maxZoom: number;
  demo: boolean;
  archiveBytes: number;
  totalBytes: number;
  archiveSha256: string;
  archivePath: string;
  stylePath: string;
  assets: OfflineAsset[];
};
export type OfflineStatus = 'idle' | 'checking' | 'available' | 'missing' | 'corrupt' | 'insufficient' | 'failed';
export type PreparedOfflineMap = {
  region: OfflineRegion;
  style: Record<string, unknown>;
  verifiedAt: string;
};

const archiveLoads = new Map<string, Promise<ArrayBuffer>>();
const assetLoads = new Map<string, Promise<ArrayBuffer>>();
let registryPromise: Promise<OfflineRegion[]> | null = null;
let protocolRegistration: Promise<void> | null = null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function finiteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function safePath(value: unknown, regionId: string): value is string {
  return typeof value === 'string' && value.startsWith(`${assetRoot}${regionId}/`) && !value.includes('..');
}

async function digest(value: ArrayBuffer): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', value);
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function contentType(path: string): string {
  if (path.endsWith('.json')) return 'application/json';
  if (path.endsWith('.pbf')) return 'application/x-protobuf';
  if (path.endsWith('.png')) return 'image/png';
  if (path.endsWith('.pmtiles')) return 'application/octet-stream';
  return 'application/octet-stream';
}

function parseAsset(value: unknown, regionId: string): OfflineAsset | null {
  if (!isRecord(value) || !safePath(value.path, regionId) || !finiteNumber(value.bytes) || !Number.isInteger(value.bytes)
    || value.bytes <= 0 || typeof value.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(value.sha256)) return null;
  return { path: value.path, bytes: value.bytes, sha256: value.sha256 };
}

function parseRegion(value: unknown): OfflineRegion | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !/^[a-z0-9][a-z0-9-]{2,79}$/.test(value.id)
    || typeof value.name !== 'string' || !value.name || typeof value.description !== 'string'
    || typeof value.assetVersion !== 'string' || typeof value.dataset !== 'string'
    || typeof value.licence !== 'string' || !Array.isArray(value.bbox) || value.bbox.length !== 4
    || !value.bbox.every(finiteNumber) || !Array.isArray(value.center) || value.center.length !== 2
    || !value.center.every(finiteNumber) || !finiteNumber(value.minZoom) || !finiteNumber(value.maxZoom)
    || value.demo !== true || !finiteNumber(value.archiveBytes) || !finiteNumber(value.totalBytes)
    || typeof value.archiveSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(value.archiveSha256)
    || !safePath(value.archivePath, value.id) || !safePath(value.stylePath, value.id)
    || !Array.isArray(value.assets)) return null;
  const assets = value.assets.map(asset => parseAsset(asset, value.id as string));
  if (assets.some(asset => !asset)) return null;
  const typedAssets = assets as OfflineAsset[];
  const archive = typedAssets.find(asset => asset.path === value.archivePath);
  const style = typedAssets.find(asset => asset.path === value.stylePath);
  if (!archive || !style || archive.sha256 !== value.archiveSha256
    || archive.bytes !== value.archiveBytes || typedAssets.reduce((sum, item) => sum + item.bytes, 0) !== value.totalBytes) return null;
  return {
    id: value.id, name: value.name, description: value.description, assetVersion: value.assetVersion,
    dataset: value.dataset, licence: value.licence, bbox: value.bbox as OfflineRegion['bbox'],
    center: value.center as OfflineRegion['center'], minZoom: value.minZoom, maxZoom: value.maxZoom,
    demo: true, archiveBytes: value.archiveBytes, totalBytes: value.totalBytes,
    archiveSha256: value.archiveSha256, archivePath: value.archivePath, stylePath: value.stylePath, assets: typedAssets,
  };
}

function parseRegistry(value: unknown): OfflineRegion[] {
  if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.regions)) throw new Error('離線地圖清單格式不正確。');
  const regions = value.regions.map(parseRegion).filter((region): region is OfflineRegion => region !== null);
  if (regions.length === 0 || new Set(regions.map(region => region.id)).size !== regions.length) throw new Error('沒有可用的合法離線地圖區域。');
  return regions;
}

function parseSettings(value: unknown): OfflineSettings {
  if (value === null) return { version: 1, enabled: false, regionId: null };
  const source = typeof value === 'string' ? JSON.parse(value) as unknown : value;
  if (!isRecord(source) || Object.keys(source).some(key => !['version', 'enabled', 'regionId'].includes(key))
    || source.version !== 1 || typeof source.enabled !== 'boolean'
    || !(source.regionId === null || (typeof source.regionId === 'string' && /^[a-z0-9][a-z0-9-]{2,79}$/.test(source.regionId)))) {
    return { version: 1, enabled: false, regionId: null };
  }
  return { version: 1, enabled: source.enabled, regionId: source.regionId as string | null };
}

export function readOfflineSettings(storage: Storage): OfflineSettings {
  try { return parseSettings(storage.getItem(offlineSettingsKey)); }
  catch { return { version: 1, enabled: false, regionId: null }; }
}

export function writeOfflineSettings(storage: Storage, settings: OfflineSettings): OfflineSettings {
  const next = parseSettings(JSON.stringify(settings));
  storage.setItem(offlineSettingsKey, JSON.stringify(next));
  return next;
}

export async function loadOfflineRegions(): Promise<OfflineRegion[]> {
  if (!registryPromise) {
    registryPromise = fetch(offlineRegistryPath, { cache: 'reload' })
      .then(async response => {
        if (!response.ok) throw new Error(`離線地圖清單 HTTP ${response.status}`);
        return parseRegistry(await response.json());
      })
      .catch(error => {
        registryPromise = null;
        throw error;
      });
  }
  return registryPromise;
}

export async function findOfflineRegion(regionId: string | null): Promise<OfflineRegion | null> {
  if (!regionId) return null;
  return (await loadOfflineRegions()).find(region => region.id === regionId) ?? null;
}

const offlineOrigin = 'https://offline.rune.local';
const offlineAssetBase = `${offlineAssetProtocol}://local`;
function normalizeCacheUrl(path: string) {
  return `${offlineOrigin}${path}`;
}

async function openOfflineCache() {
  if (!('caches' in globalThis)) throw new Error('此瀏覽器不支援離線地圖所需的快取空間。');
  return caches.open(offlineCacheName);
}

async function cachedAsset(path: string): Promise<ArrayBuffer> {
  const cache = await openOfflineCache();
  const response = await cache.match(normalizeCacheUrl(path));
  if (!response) throw new Error('離線地圖資源尚未安裝。');
  return response.arrayBuffer();
}

async function verifyAsset(asset: OfflineAsset, bytes?: ArrayBuffer): Promise<ArrayBuffer> {
  const data = bytes ?? await cachedAsset(asset.path);
  if (data.byteLength !== asset.bytes || await digest(data) !== asset.sha256) throw new Error('離線地圖資產校驗失敗。');
  return data;
}

export function primeOfflineArchive(region: OfflineRegion): Promise<ArrayBuffer> {
  const existing = archiveLoads.get(region.archivePath);
  if (existing) return existing;
  const pending = (async () => {
    const asset = region.assets.find(item => item.path === region.archivePath);
    if (!asset) throw new Error('離線地圖清單缺少圖資封包。');
    return verifyAsset(asset);
  })().catch(error => {
    archiveLoads.delete(region.archivePath);
    throw error;
  });
  archiveLoads.set(region.archivePath, pending);
  return pending;
}

async function loadOfflineAsset(path: string): Promise<ArrayBuffer> {
  const existing = assetLoads.get(path);
  if (existing) return existing;
  const pending = cachedAsset(path).catch(error => {
    assetLoads.delete(path);
    throw error;
  });
  assetLoads.set(path, pending);
  return pending;
}

class CacheBackedArchiveSource implements Source {
  private readonly url: string;
  private readonly loader: Promise<ArrayBuffer>;
  constructor(url: string, loader: Promise<ArrayBuffer>) { this.url = url; this.loader = loader; }
  getKey() { return this.url; }
  async getBytes(offset: number, length: number) {
    const buffer = await this.loader;
    return { data: buffer.slice(offset, offset + length) };
  }
}

function offlineAssetPath(value: string) {
  const raw = decodeURIComponent(value.slice(offlineAssetBase.length).split('?')[0]);
  if (!raw.startsWith(assetRoot) || raw.includes('..')) throw new Error('離線地圖資源路徑不合法。');
  return raw;
}

function offlineArchiveUrl(region: OfflineRegion) {
  return `${offlineArchiveProtocol}://${normalizeCacheUrl(region.archivePath)}`;
}

async function registerOfflineProtocols(region: OfflineRegion) {
  if (!protocolRegistration) {
    protocolRegistration = (async () => {
      const [{ PMTiles, Protocol }] = await Promise.all([import('pmtiles')]);
      addProtocol(offlineAssetProtocol, async request => ({
        data: await loadOfflineAsset(offlineAssetPath(request.url)),
      }));
      const archiveUrl = normalizeCacheUrl(region.archivePath);
      const archive: PMTiles = new PMTiles(new CacheBackedArchiveSource(archiveUrl, primeOfflineArchive(region)));
      const pmtiles = new Protocol();
      pmtiles.add(archive);
      addProtocol(offlineArchiveProtocol, pmtiles.tile as unknown as Parameters<typeof addProtocol>[1]);
    })().catch(error => {
      protocolRegistration = null;
      throw error;
    });
  }
  return protocolRegistration;
}

async function prepareOfflineStyle(region: OfflineRegion): Promise<Record<string, unknown>> {
  const style = JSON.parse(new TextDecoder().decode(await loadOfflineAsset(region.stylePath))) as unknown;
  if (!isRecord(style) || style.version !== 8 || !isRecord(style.sources) || !isRecord(style.sources.basemap)) throw new Error('離線地圖样式格式不正確。');
  const root = `${assetRoot}${region.id}/`;
  const sources = structuredClone(style.sources) as Record<string, unknown>;
  const basemap = sources.basemap as Record<string, unknown>;
  basemap.url = offlineArchiveUrl(region);
  return {
    ...structuredClone(style),
    sources,
    glyphs: `${offlineAssetBase}${root}glyphs/{fontstack}/{range}.pbf`,
    sprite: `${offlineAssetBase}${root}sprite`,
  };
}

export async function checkOfflineRegion(region: OfflineRegion): Promise<OfflineStatus> {
  try {
    const cache = await openOfflineCache();
    const present = await Promise.all(region.assets.map(async asset => Boolean(await cache.match(normalizeCacheUrl(asset.path)))));
    return present.every(Boolean) ? 'available' : 'missing';
  } catch {
    return 'failed';
  }
}

export async function inspectOfflineRegion(region: OfflineRegion): Promise<{ status: OfflineStatus; verifiedAt?: string }> {
  try {
    const cache = await openOfflineCache();
    const present = await Promise.all(region.assets.map(async asset => Boolean(await cache.match(normalizeCacheUrl(asset.path)))));
    if (!present.every(Boolean)) return { status: 'missing' };
    await primeOfflineArchive(region);
    return { status: 'available', verifiedAt: new Date().toISOString() };
  } catch (error) {
    return { status: String(error instanceof Error ? error.message : error).includes('校驗失敗') ? 'corrupt' : 'failed' };
  }
}

export async function installOfflineRegion(region: OfflineRegion): Promise<{ verifiedAt: string }> {
  if (!region.assets.some(asset => asset.path === region.archivePath) || !region.assets.some(asset => asset.path === region.stylePath)) {
    throw new Error('離線地圖清單缺少必要資產。');
  }
  if ('storage' in navigator && navigator.storage?.estimate) {
    const { usage = 0, quota = 0 } = await navigator.storage.estimate();
    const available = Math.max(0, quota - usage);
    if (quota > 0 && available < region.totalBytes * 1.2) throw new Error('INSUFFICIENT_STORAGE');
  }
  const cache = await openOfflineCache();
  for (const asset of region.assets) {
    const response = await fetch(asset.path, { cache: 'reload' });
    if (!response.ok) throw new Error(`${asset.path} HTTP ${response.status}`);
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength !== asset.bytes || await digest(bytes) !== asset.sha256) throw new Error('離線地圖資產校驗失敗。');
    await cache.put(normalizeCacheUrl(asset.path), new Response(bytes, {
      headers: { 'Content-Type': contentType(asset.path), 'Content-Length': String(bytes.byteLength) },
    }));
    assetLoads.delete(asset.path);
  }
  archiveLoads.delete(region.archivePath);
  await primeOfflineArchive(region);
  return { verifiedAt: new Date().toISOString() };
}

export async function clearOfflineRegion(region: OfflineRegion) {
  const cache = await openOfflineCache();
  const keys = await cache.keys();
  const prefix = `${assetRoot}${region.id}/`;
  await Promise.all(keys.filter(request => new URL(request.url).pathname.startsWith(prefix)).map(request => cache.delete(request)));
  for (const asset of region.assets) {
    archiveLoads.delete(asset.path);
    assetLoads.delete(asset.path);
  }
}

export async function prepareOfflineMap(region: OfflineRegion): Promise<PreparedOfflineMap> {
  await inspectOfflineRegion(region).then(result => {
    if (result.status !== 'available') throw new Error(result.status === 'corrupt' ? '離線地圖資產已損壞。' : '離線地圖資產尚未安裝完成。');
  });
  await registerOfflineProtocols(region);
  const style = await prepareOfflineStyle(region);
  return { region, style, verifiedAt: new Date().toISOString() };
}

export function formatOfflineBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function isOfflineCenterInRange(region: OfflineRegion, center: [number, number]) {
  const [west, south, east, north] = region.bbox;
  return center[0] >= west && center[0] <= east && center[1] >= south && center[1] <= north;
}
