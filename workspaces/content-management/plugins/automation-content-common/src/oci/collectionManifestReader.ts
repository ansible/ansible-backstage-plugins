/**
 * Collection MANIFEST.json reader.
 *
 * A published Ansible collection is an OCI artifact whose `MANIFEST.json`
 * layer carries `collection_info` — the metadata authority for the
 * collection: namespace, name, version, tags, authors and dependencies.
 * The Portal reads that layer and nothing else; OCI annotations are
 * transport metadata and never a source of collection facts.
 *
 * Two publish shapes arrive in the wild and both must catalogue
 * identically:
 * - install-set style: per-file layers keyed by the
 *   `org.opencontainers.image.title` annotation (`MANIFEST.json`,
 *   optionally `README.md`);
 * - registry-push style: the whole collection tarball wrapped in one
 *   layer with artifactType `application/vnd.ansible.collection.v1`.
 */

import { gunzipSync } from 'node:zlib';
import type { OCIClient } from './OCIClient';
import { isVerifiedOciDigest } from './discovery';
import { RegistryVerificationError } from './types';
import type { Descriptor } from './types';

/** Ceiling on a MANIFEST.json blob fetch. A real manifest is a few KiB. */
const MAX_MANIFEST_BYTES = 4 * 1024 * 1024;

/** Same bound as contentManifestReader: registry data is never trusted. */
const MAX_DECOMPRESSED_BYTES = 64 * 1024 * 1024;

const TAR_GZIP = 'application/vnd.oci.image.layer.v1.tar+gzip';
const TAR_PLAIN = 'application/vnd.oci.image.layer.v1.tar';
const TAR_BLOCK = 512;

/** Parsed `collection_info` from MANIFEST.json. */
export interface CollectionInfo {
  namespace: string;
  name: string;
  version: string;
  description?: string;
  authors?: string[];
  license?: string[];
  tags?: string[];
  dependencies?: Record<string, string>;
  readme?: string;
  documentation?: string;
  homepage?: string;
  issues?: string;
  repository?: string;
}

/** Best-effort parse; unknown shapes return undefined, never throw. */
function parseCollectionInfo(raw: string): CollectionInfo | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }

  if (typeof parsed !== 'object' || parsed === null) return undefined;
  const manifest = parsed as {
    collection_info?: unknown;
    format?: unknown;
  };

  const info = manifest.collection_info;
  if (typeof info !== 'object' || info === null) return undefined;
  const ci = info as Record<string, unknown>;

  if (
    typeof ci.namespace !== 'string' ||
    typeof ci.name !== 'string' ||
    typeof ci.version !== 'string'
  ) {
    return undefined;
  }

  const stringArray = (value: unknown): string[] | undefined =>
    Array.isArray(value) && value.every(v => typeof v === 'string')
      ? (value as string[])
      : undefined;

  return {
    namespace: ci.namespace,
    name: ci.name,
    version: ci.version,
    description:
      typeof ci.description === 'string' ? ci.description : undefined,
    authors: stringArray(ci.authors),
    license: stringArray(ci.license),
    tags: stringArray(ci.tags),
    dependencies:
      typeof ci.dependencies === 'object' &&
      ci.dependencies !== null &&
      Object.values(ci.dependencies).every(v => typeof v === 'string')
        ? (ci.dependencies as Record<string, string>)
        : undefined,
    readme: typeof ci.readme === 'string' ? ci.readme : undefined,
    documentation:
      typeof ci.documentation === 'string' ? ci.documentation : undefined,
    homepage: typeof ci.homepage === 'string' ? ci.homepage : undefined,
    issues: typeof ci.issues === 'string' ? ci.issues : undefined,
    repository: typeof ci.repository === 'string' ? ci.repository : undefined,
  };
}

/** POSIX tar sets `ustar` magic at offset 257. */
function looksLikeTar(data: Buffer): boolean {
  return (
    data.length >= 265 &&
    data.subarray(257, 262).toString('utf8').startsWith('ustar')
  );
}

function extractFromTar(tar: Buffer, filename: string): Buffer | undefined {
  let offset = 0;
  while (offset + TAR_BLOCK <= tar.length) {
    const header = tar.subarray(offset, offset + TAR_BLOCK);
    // Two consecutive zero blocks mark end-of-archive.
    if (header.every(byte => byte === 0)) return undefined;
    const name = header.subarray(0, 100).toString('utf8').split('\0')[0];
    const size = parseInt(
      header.subarray(124, 136).toString('utf8').split('\0')[0].trim(),
      8,
    );

    // Reject hostile/invalid headers: negative, non-finite, or
    // members whose data extends past the buffer.
    if (!Number.isFinite(size) || size < 0) return undefined;
    const dataStart = offset + TAR_BLOCK;
    if (dataStart + size > tar.length) return undefined;

    if (!filename || name === filename || name.endsWith(`/${filename}`)) {
      return tar.subarray(dataStart, dataStart + size);
    }

    // Entries are padded to 512-byte boundaries; the loop always
    // advances by at least one block.
    offset = dataStart + Math.ceil(size / TAR_BLOCK) * TAR_BLOCK;
  }
  return undefined;
}

function decodePayload(
  blob: Buffer,
  filename: string,
  mediaType?: string,
): Buffer | undefined {
  let data = blob;

  if (
    mediaType === TAR_GZIP ||
    (blob.length >= 2 && blob[0] === 0x1f && blob[1] === 0x8b)
  ) {
    try {
      // Bound decompression: a gzip bomb from a hostile registry must not
      // exhaust backend memory.
      data = gunzipSync(blob, { maxOutputLength: MAX_DECOMPRESSED_BYTES });
    } catch {
      return undefined;
    }
  }

  if (mediaType === TAR_GZIP || mediaType === TAR_PLAIN || looksLikeTar(data)) {
    const extracted = extractFromTar(data, filename);
    if (extracted) data = extracted;
  }

  return data;
}

/** Find one layer by its `org.opencontainers.image.title` annotation. */
function layerByTitle(
  layers: readonly Descriptor[],
  title: string,
): Descriptor | undefined {
  return layers.find(
    layer =>
      (layer.annotations?.['org.opencontainers.image.title'] ?? undefined) ===
      title,
  );
}

/**
 * Read `MANIFEST.json` from a published collection artifact.
 *
 * Returns the parsed `collection_info` when the artifact is a collection
 * with a readable manifest. Distinct failure classes, deliberately:
 *
 * - Not a collection artifact (no MANIFEST.json layer in any accepted
 *   shape): returns undefined. The caller skips the artifact — it is
 *   some other content type, not a degraded collection.
 * - Manifest oversized, malformed JSON, or `collection_info` missing
 *   required fields: returns undefined. The artifact is corrupt or
 *   hostile; the caller skips it.
 * - Transient fetch failure (blob GET fails after the descriptor
 *   validated): throws. The caller must keep the previous view of the
 *   repository rather than treat the artifact as absent.
 */
export async function readCollectionManifest(
  client: OCIClient,
  repository: string,
  layers: readonly Descriptor[],
): Promise<CollectionInfo | undefined> {
  const manifestLayer =
    layerByTitle(layers, 'MANIFEST.json') ??
    (layers.find(
      layer =>
        layer.mediaType ===
        'application/vnd.ansible.collection.manifest.v1+json',
    ) as Descriptor | undefined);
  if (!manifestLayer) {
    // Registry-push style: the whole collection tarball as the single
    // layer (what `ansible-galaxy publish` produces). Only plausible
    // when there is exactly one layer; anything else is not a
    // collection artifact.
    const sole = layers.length === 1 ? layers[0] : undefined;
    // A titled single layer is some other file (README, config), not
    // the tarball wrapper; the fallback applies only to untitled
    // layers, which is what `ansible-galaxy publish` produces.
    const untitled =
      sole && !sole.annotations?.['org.opencontainers.image.title']
        ? sole
        : undefined;
    return untitled
      ? readFromTarballLayer(client, repository, untitled)
      : undefined;
  }

  // A declared manifest beyond the bound is corrupt or hostile: never fetch.
  if (
    manifestLayer.size === undefined ||
    !Number.isSafeInteger(manifestLayer.size) ||
    manifestLayer.size < 0 ||
    manifestLayer.size > MAX_MANIFEST_BYTES ||
    // An unparseable digest is corrupt registry data: skip the
    // artifact rather than treat it as a transient failure.
    !isVerifiedOciDigest(manifestLayer.digest)
  ) {
    return undefined;
  }

  let manifestBuffer: Buffer | undefined;
  try {
    manifestBuffer = await client.getBlob(repository, manifestLayer, {
      maxBytes: MAX_MANIFEST_BYTES,
    });
  } catch (error) {
    // Digest/size verification failure is corrupt registry
    // data: skip the artifact. Transport failures (timeout,
    // reset) propagate so the scan is marked incomplete.
    if (error instanceof RegistryVerificationError) return undefined;
    throw error;
  }
  if (!manifestBuffer) {
    // Blob GET failed after the descriptor validated: treat as transient.
    throw new Error(
      `collection manifest layer unreadable for ${logRepository(repository)}`,
    );
  }

  const decoded = decodePayload(
    manifestBuffer,
    'MANIFEST.json',
    manifestLayer.mediaType,
  );
  if (!decoded) return undefined;

  return parseCollectionInfo(decoded.toString('utf8'));
}

/**
 * Registry-push style: the sole layer is the collection tarball. The
 * tarball may be gzip-compressed and its members may sit under a
 * directory prefix (`namespace-name-version/…`); extraction finds
 * MANIFEST.json anywhere in the archive. The tarball is bounded by
 * the decompression limit: extraction scans, it does not load
 * members wholesale.
 */
async function readFromTarballLayer(
  client: OCIClient,
  repository: string,
  layer: Descriptor,
): Promise<CollectionInfo | undefined> {
  if (
    layer.size === undefined ||
    !Number.isSafeInteger(layer.size) ||
    layer.size <= 0 ||
    layer.size > MAX_DECOMPRESSED_BYTES ||
    !isVerifiedOciDigest(layer.digest)
  ) {
    return undefined;
  }

  let blob: Buffer | undefined;
  try {
    blob = await client.getBlob(repository, layer, {
      maxBytes: MAX_DECOMPRESSED_BYTES,
    });
  } catch (error) {
    // Digest/size verification failure is corrupt registry
    // data: skip the artifact. Transport failures (timeout,
    // reset) propagate so the scan is marked incomplete.
    if (error instanceof RegistryVerificationError) return undefined;
    throw error;
  }
  if (!blob) {
    // Blob GET failed after the descriptor validated: treat as transient.
    throw new Error(
      `collection tarball unreadable for ${logRepository(repository)}`,
    );
  }

  const decoded = decodePayload(blob, 'MANIFEST.json', layer.mediaType);
  if (!decoded) return undefined;
  return parseCollectionInfo(decoded.toString('utf8'));
}

/** Registry strings never reach logs raw; keep the same discipline as OCIClient. */
function logRepository(repository: string): string {
  return `${repository.length}b-repository`;
}
