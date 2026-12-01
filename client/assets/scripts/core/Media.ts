import { Asset, AssetManager, assetManager, resources } from 'cc';
import { host } from './PlatformAdapter';

let remote: Promise<AssetManager.Bundle | null> | undefined;
function mediaBundle() {
  const url = host.CLASSROOM_MEDIA_URL;
  if (!url) return Promise.resolve(resources);
  remote ??= new Promise((resolve) => {
    assetManager.loadBundle(url, (error, bundle) => resolve(error ? null : bundle));
  });
  return remote;
}

export async function media<T extends Asset>(path: string, type: new () => T): Promise<T | null> {
  const bundle = await mediaBundle();
  const source = bundle?.getInfoWithPath(path, type) ? bundle : resources;
  if (!source.getInfoWithPath(path, type)) return null;
  return new Promise((resolve) =>
    source.load(path, type, (error, asset) => resolve(error ? null : asset)),
  );
}
