# CollectionEntityProvider — OCI to catalog conversion

The `CollectionEntityProvider` scans OCI registries for Ansible collection
artifacts and converts each one into a Backstage `Component` entity. This
guide walks through the full pipeline: how registries are discovered, how
manifests are filtered, and how every field of the resulting catalog entity is
derived from OCI data.

## Manifest filtering

Each unique manifest is fetched and must pass two checks:

1. It must be a valid OCI manifest (not an index or foreign type).
2. Its `artifactType` must be `application/vnd.ansible.collection.v1`.

Manifests that fail either check are silently skipped — they are not
collection artifacts.

## Annotation mapping

Collection metadata is extracted from the OCI manifest's
[pre-defined annotation keys](https://github.com/opencontainers/image-spec/blob/main/annotations.md).
Every field has a fallback so that a partially annotated manifest still
produces a usable entity.

| OCI annotation                       | Used for                  | Fallback                      |
| ------------------------------------ | ------------------------- | ----------------------------- |
| `org.opencontainers.image.namespace` | `collection_namespace`    | `"unknown"`                   |
| `org.opencontainers.image.name`      | `collection_name`         | repository name               |
| `org.opencontainers.image.version`   | `collection_version`      | first tag, or `"unknown"`     |
| `org.opencontainers.image.title`     | entity title prefix       | `"{namespace}.{name}"`        |
| `org.opencontainers.image.source`    | source link in `metadata` | omitted if missing or invalid |
| `org.opencontainers.image.tags`      | `collection_tags`         | `[]` (comma-separated in OCI) |
| `org.opencontainers.image.authors`   | `collection_authors`      | `[]` (comma-separated in OCI) |
| `org.opencontainers.image.readme`    | `collection_readme_url`   | `""` (see readme resolution)  |

## Readme resolution

The readme URL is resolved from the manifest layers, not from an external
URL. The process:

1. Read the `org.opencontainers.image.readme` manifest annotation to get the
   readme file path (e.g. `README.md`).
2. Search the manifest's `layers` array for a layer whose
   `org.opencontainers.image.title` annotation matches that path.
3. Accept the layer only when **all** of these conditions hold:
   - Exactly one layer matches (ambiguous matches are rejected).
   - The layer's `mediaType` is `text/markdown`, `text/plain`, or
     `text/x-rst`.
   - The layer's `digest` is a valid `sha256:` (64 hex chars) or `sha512:`
     (128 hex chars) string.
   - The layer's `size` is a safe integer ≥ 0.

When accepted, `collection_readme_url` is set to `oci://<digest>` — a
scheme the frontend resolves by fetching the blob from the registry. When
any check fails (or the annotation is absent), the field defaults to `""`.

## Entity name

The entity `name` is built by joining four parts with hyphens, lowercased,
with non-alphanumeric characters replaced by hyphens, and truncated to 63
characters (Backstage's entity name limit):

```text
{registry.name}-{namespace}-{collection_name}-{version}
```

For example, a collection `ericcames.aap_as_code` version `1.0.2` from a
registry named `zot` produces:

```
zot-ericcames-aap_as_code-1.0.2
```

## Resulting entity shape

A complete entity looks like this:

```yaml
apiVersion: backstage.io/v1alpha1
kind: Component
metadata:
  name: zot-ericcames-aap_as_code-1.0.2
  title: 'ericcames.aap_as_code 1.0.2'
  description: 'Ansible collection ericcames.aap_as_code v1.0.2'
  tags:
    - ansible-collection
  links:
    - url: https://github.com/ericcames/aap_as_code # only if source is a valid URL
      title: Source
  annotations:
    backstage.io/managed-by-location: 'oci-registry:zot/ericcames/aap_as_code@sha256:abc...'
    backstage.io/managed-by-origin-location: 'oci-registry:zot/ericcames/aap_as_code@sha256:abc...'
    ansible.com/registry: zot
    ansible.com/repository: ericcames/aap_as_code
    ansible.com/digest: 'sha256:abc...'
    ansible.com/tags: '1.0.2,latest'
    ansible.com/collection: ericcames.aap_as_code
    ansible.com/version: '1.0.2'
    ansible.io/collection-source: oci-registry
    ansible.io/is-latest-version: 'true'
spec:
  type: ansible-collection
  lifecycle: production
  owner: unknown
  collection_namespace: ericcames
  collection_name: aap_as_code
  collection_version: '1.0.2'
  collection_full_name: ericcames.aap_as_code
  collection_tags: []
  collection_authors: []
  collection_readme_url: 'oci://sha256:def...' # or "" if no readme layer
```

## Error handling and completeness

The provider uses a **full mutation** (`type: 'full'`), which means it
replaces the entire set of entities it owns in the catalog. To prevent a
partial scan from deleting entities that exist in an unreachable registry, the
provider tracks whether any registry or repository scan failed. If any scan
is incomplete, the entire run throws and the catalog snapshot is left
unchanged.

This all-or-nothing approach means:

- A single registry being down prevents all registries from updating.
- A single repository returning errors within a registry marks that
  registry's scan as incomplete.
- The catalog never shows a partial view — it either reflects the full
  current state or keeps the previous full state.
