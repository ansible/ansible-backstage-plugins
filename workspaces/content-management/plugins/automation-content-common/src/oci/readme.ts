/**
 * Collection README policy, shared by the provider that stamps entity
 * annotations and the router that serves the file content.
 *
 * The README of an OCI collection is a regular artifact layer whose title
 * annotation names it. Both the scan-time decision (which layer is the
 * README) and the request-time decision (which layer may be served) must
 * apply the same rules, so the rules live here in the content-type-neutral
 * common package: a layer counts as the README only when exactly one layer
 * carries the expected title, its media type is one of the accepted text
 * forms, and its digest is a verified digest form. Anything else —
 * ambiguity, unexpected media type, unverifiable digest — means "no
 * README", never a best-effort guess.
 */

import { OCIClient } from './OCIClient';
import { isOciRepositoryName, isVerifiedOciDigest } from './discovery';
import {
  isIndex,
  isOciManifest,
  MediaTypes,
  RegistryVerificationError,
} from './types';

/** Ceiling on a served README blob. Anything larger is refused, not truncated. */
export const MAX_COLLECTION_README_BYTES = 1024 * 1024;

/** Media types a README layer may carry to be rendered as text. */
export const COLLECTION_README_MEDIA_TYPES = new Set([
  'text/markdown',
  'text/plain',
  'text/x-rst',
]);

/** Whether a media type is one the Portal will render as README text. */
export function isCollectionReadmeMediaType(value: string): boolean {
  return COLLECTION_README_MEDIA_TYPES.has(value);
}

/** The artifact type a manifest must carry to be a collection at all. */
export const COLLECTION_ARTIFACT_TYPE = 'application/vnd.ansible.collection.v1';

/** Ceiling on the manifest fetched while locating the README layer. */
export const MAX_README_MANIFEST_BYTES = 4 * 1024 * 1024;

const OCI_TITLE = 'org.opencontainers.image.title';
const OCI_README = 'org.opencontainers.image.readme';

/** A README read from an OCI collection manifest, ready to serve as text. */
export interface OciCollectionReadme {
  text: string;
  mediaType: string;
}

/**
 * Locate and read the README layer of a collection artifact.
 *
 * The manifest's `org.opencontainers.image.readme` annotation names the file,
 * and the layer whose `org.opencontainers.image.title` matches is the README.
 * Every gate from the policy above is applied here against the live manifest,
 * so a stale or forged entity annotation cannot select an arbitrary layer:
 * the digest is verified by the bounded transport, the artifact type must be
 * the collection type, exactly one layer may match the title, and the blob
 * must decode as clean UTF-8 text within the size ceiling. Any failure means
 * "no README" — callers render the empty state rather than a best guess.
 */
export async function readOciCollectionReadme(
  client: OCIClient,
  request: { repository: string; digest: string },
): Promise<OciCollectionReadme | undefined> {
  const { repository, digest } = request;
  if (!isOciRepositoryName(repository) || !isVerifiedOciDigest(digest))
    return undefined;

  const artifact = await client.getManifest(repository, digest, {
    maxBytes: MAX_README_MANIFEST_BYTES,
  });
  if (artifact.digest !== digest) return undefined;

  const { manifest } = artifact;
  if (!isOciManifest(manifest) || isIndex(manifest)) return undefined;
  if (
    manifest.artifactType !== COLLECTION_ARTIFACT_TYPE ||
    (manifest.mediaType !== undefined &&
      manifest.mediaType !== MediaTypes.ociManifest)
  )
    return undefined;

  const declaredTitle = manifest.annotations?.[OCI_README];
  if (typeof declaredTitle !== 'string' || declaredTitle.length === 0)
    return undefined;

  const matching = manifest.layers.filter(
    layer => layer.annotations?.[OCI_TITLE] === declaredTitle,
  );
  const [layer] = matching;
  if (
    matching.length !== 1 ||
    !COLLECTION_README_MEDIA_TYPES.has(layer.mediaType) ||
    !isVerifiedOciDigest(layer.digest) ||
    !Number.isSafeInteger(layer.size) ||
    layer.size < 0 ||
    layer.size > MAX_COLLECTION_README_BYTES
  )
    return undefined;

  let bytes: Buffer | undefined;
  try {
    bytes = await client.getBlob(repository, layer, {
      maxBytes: layer.size,
    });
  } catch (error) {
    // Verification failure is corrupt registry data: no README.
    // Transport failures propagate so the scan is marked incomplete.
    if (error instanceof RegistryVerificationError) return undefined;
    throw error;
  }
  if (!bytes) return undefined;

  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return undefined;
  }
  if (!text.trim() || /\p{Cc}/u.test(text.replace(/[\t\n\r]/g, '')))
    return undefined;

  return { text, mediaType: layer.mediaType };
}
