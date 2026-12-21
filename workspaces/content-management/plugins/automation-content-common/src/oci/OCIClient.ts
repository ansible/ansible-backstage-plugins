import { createHash } from 'node:crypto';
import type { Agent, RequestInit as UndiciRequestInit } from 'undici';
import { createAdditiveTrustConnector } from './AdditiveTrustConnector';
import { DigestCache, digestKey } from './DigestCache';
import {
  isOciDigest,
  isVerifiedOciDigest,
  readInventoryNames,
  readReferrerIndex,
  referrerSigningOutcome,
  taggedSignatureOutcome,
} from './discovery';
import { logSafeText } from './logSafeText';
import {
  CredentialRedactor,
  MAX_RUNTIME_SECRET_TTL_MS,
  redactorForConnections,
} from '../security/CredentialRedactor';
import {
  ArtifactRef,
  Descriptor,
  ImageConfig,
  Manifest,
  MANIFEST_ACCEPT,
  MediaTypes,
  RegistryConnection,
  RegistryError,
  RegistryVerificationError,
  ResolvedArtifact,
  SigningEvidence,
  SigningObservation,
  isIndex,
} from './types';

interface RegistryDiscoveryOptions {
  strict?: boolean;
}

interface ManifestHead {
  digest?: string;
  mediaType?: string;
  status: number;
  lastModified?: string;
}

interface ReferrerDiscovery {
  referrers: Descriptor[];
  outcome: SigningEvidence['outcome'];
}

/** Ceiling on followed redirects — a registry redirecting more than this is a loop. */
const MAX_REDIRECT_HOPS = 5;

/**
 * Ceiling on cached bearer tokens. The cache is keyed by the registry-controlled
 * challenge scope, so it must stay bounded however creatively a registry issues
 * scopes. Well-behaved registries use a handful; a thousand covers pathological
 * ones without meaningful memory.
 */
const TOKEN_CACHE_MAX_ENTRIES = 1_000;
const DEFAULT_TOKEN_CACHE_TTL_MS = 300_000;
const MAX_TOKEN_RESPONSE_BYTES = 64 * 1024;
const MAX_BEARER_TOKEN_LENGTH = 16 * 1024;
/** Byte cap for a single discovery page (catalog or tag listing). */
const MAX_INVENTORY_PAGE_BYTES = 1024 * 1024;
/** Page cap for one catalog or tag listing pagination walk. */
const MAX_INVENTORY_PAGES = 1_000;

/**
 * undici is loaded lazily, and only by the default transport. This package also
 * runs under jsdom, where undici's web-global dependencies do not exist, and is
 * compiled for environments that must never see a node-only HTTP client.
 * Injecting a `fetch` — which every hermetic test does — bypasses this entirely.
 */
let undiciModule: Promise<typeof import('undici')> | undefined;

/**
 * Load undici once, lazily — only the default transport calls this.
 *
 * The CommonJS fallback exists for jest, whose VM has no dynamic-import
 * callback; the `require` there resolves the same module the dynamic import
 * would.
 */
function loadUndici(): Promise<typeof import('undici')> {
  undiciModule ??= import('undici').catch(() => {
    // Jest executes modules in a VM that has no dynamic-import callback; its
    // CommonJS `require` is available instead. Outside jest the dynamic import
    // above succeeds — or is compiled to `require` — so this never runs.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('undici') as typeof import('undici');
  });
  return undiciModule;
}

/**
 * The request shape every transport receives from this client.
 *
 * `redirect` is always `'manual'`: the client follows redirects itself, hop by
 * hop, so the trust policy can see each one.
 */
export interface TransportInit {
  method?: string;
  headers?: Record<string, string>;
  redirect?: 'manual';
  signal?: AbortSignal;
}

/**
 * Injected so tests can drive the client without a network.
 *
 * The transport-trust policy applies before any transport, injected or real: a
 * plain-HTTP URL is refused unless the connection opted out with `insecure: true`.
 * The client follows redirects itself — an injected transport receives
 * `redirect: 'manual'` and must honor it by returning the redirect response
 * rather than following it, or the policy cannot see each hop.
 */
export type FetchLike = (
  url: string,
  init?: TransportInit,
) => Promise<Response>;

export interface OCIClientOptions {
  fetch?: FetchLike;
  /** Per-request timeout. */
  timeoutMs?: number;
  logger?: { debug(msg: string): void; warn(msg: string): void };
  /**
   * Where this client's credentials are redacted. When omitted, one is built
   * from the connection itself, so a standalone client still protects its own
   * logs. Composition roots that need runtime-minted tokens recognised
   * elsewhere — an index serving API responses — pass their shared instance.
   */
  redactor?: CredentialRedactor;
  /**
   * Cache for digest-addressed reads only. Tag lookups are never cached — a tag is a
   * mutable pointer, and caching one is how a catalog starts lying about an image.
   */
  cache?: DigestCache;
}

interface AuthChallenge {
  realm: string;
  service?: string;
  scope?: string;
}

/**
 * Upper bound for a single blob download. Blob descriptors are registry
 * controlled; anything declaring more than this is refused rather than read
 * into memory.
 */
const MAX_BLOB_BYTES = 512 * 1024 * 1024;

function cancelBody(body: { cancel(): Promise<void> } | null): void {
  // Start cancellation without waiting for transport cleanup to settle.
  void body?.cancel?.().catch(() => {});
}

function checkDeadline(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException('Request aborted', 'AbortError');
  }
}

/** Read the actual decoded stream; headers and descriptor sizes are only hints. */
async function readBoundedBody(
  response: Response,
  maxBytes: number,
  signal?: AbortSignal,
): Promise<Buffer | undefined> {
  const body = response.body;
  if (!body) return undefined;
  const reader = body.getReader();
  // Cancel the pending read even if an injected transport does not cancel its
  // stream on abort. Do not treat the resulting EOF as a complete body.
  const onAbort = () => cancelBody(reader);
  signal?.addEventListener('abort', onAbort, { once: true });
  let size = 0;
  let finished = false;
  try {
    checkDeadline(signal);
    const contentEncoding = response.headers.get('content-encoding');
    if (
      (!contentEncoding || contentEncoding.toLowerCase() === 'identity') &&
      Number(response.headers.get('content-length')) > maxBytes
    )
      return undefined;
    const bytes = Buffer.allocUnsafe(maxBytes);
    for (;;) {
      const { done, value } = await reader.read();
      checkDeadline(signal);
      if (done) {
        finished = true;
        return bytes.subarray(0, size);
      }
      if (value.byteLength > maxBytes - size) return undefined;
      bytes.set(value, size);
      size += value.byteLength;
    }
  } finally {
    signal?.removeEventListener('abort', onAbort);
    if (!finished) cancelBody(reader);
    reader.releaseLock();
  }
}

function matchesDigest(bytes: Buffer, digest: string): boolean {
  const algorithm = digest.split(':', 1)[0];
  return (
    (algorithm === 'sha256' || algorithm === 'sha512') &&
    `${algorithm}:${createHash(algorithm).update(bytes).digest('hex')}` ===
      digest
  );
}

/**
 * Parse the `k="v"` parameters of a challenge header.
 *
 * Quote-aware scanning instead of a `matchAll` regex: the header is registry
 * controlled, and backtracking patterns like `(\w+)="([^"]*)"` run in
 * polynomial time on hostile input. Splitting on commas would break values
 * that legitimately contain one, so the scan tracks quotes explicitly.
 */
function parseChallengeParams(input: string): Record<string, string> {
  const params: Record<string, string> = {};
  let i = 0;
  while (i < input.length) {
    const eq = input.indexOf('="', i);
    if (eq < 0) break;
    // The key is the word-character run immediately before `="`.
    let keyStart = eq;
    while (keyStart > i && /\w/.test(input[keyStart - 1])) keyStart--;
    const key = input.slice(keyStart, eq);
    let valueEnd = eq + 2;
    while (valueEnd < input.length && input[valueEnd] !== '"') valueEnd++;
    if (key) params[key] = input.slice(eq + 2, valueEnd);
    i = valueEnd + 1;
  }
  return params;
}

/**
 * A client for the OCI Distribution Specification v2.
 *
 * Scope is deliberately narrow: metadata only. There is no blob streaming to consumers
 * because the Portal is never in the artifact data path — Controller, EDA and podman pull
 * from the registry directly. The client fetches metadata blobs for backend consumers.
 *
 * Nothing here knows what an execution environment or a collection is.
 *
 * Transport trust is policy, not accident: every request goes out over HTTPS with
 * certificate verification unless the connection explicitly opts out with
 * `insecure: true` — an opt-out that is warned about when the client is created
 * and that also admits plain HTTP. See the `insecure` field on `RegistryConnection`.
 *
 * Three properties hold by construction, not by convention:
 *
 * - Every request is checked, including each hop of a redirect. Redirects are
 *   followed manually so an HTTPS endpoint cannot downgrade a request to plain
 *   HTTP inside the transport, where the connection's policy would never see it.
 * - The check reads the URL through the URL parser, not a string pattern: the
 *   parser is the authority on which transport a URL asks for, and patterns are
 *   bypassable by spelling (`http:\\host` is plain HTTP once parsed).
 * - Verification is pinned per connection. A dispatcher that leaves
 *   `rejectUnauthorized` to the ambient default would inherit any process-wide
 *   `NODE_TLS_REJECT_UNAUTHORIZED=0` set for unrelated reasons, silently
 *   disabling this connection's verification.
 * - Trust is additive: a connection with a `ca` bundle accepts certificates
 *   that chain to the bundle *or* to the process's default root store, so a
 *   registry behind a private CA can still redirect to, or authenticate
 *   through, a host the process already trusts. Both paths verify the
 *   certificate and the hostname; neither admits plain HTTP.
 */
export class OCIClient {
  private readonly fetchImpl: FetchLike;
  private readonly timeoutMs: number;
  private readonly logger?: OCIClientOptions['logger'];
  private readonly cache?: DigestCache;
  /**
   * Knows every credential this connection can produce, including tokens it
   * exchanges at runtime. Every log line and every thrown message passes
   * through it.
   */
  private readonly redactor: CredentialRedactor;
  /** Whether this connection explicitly opted out of transport trust. */
  private readonly allowInsecure: boolean;
  /** Built lazily by verified connections — see the class docblock. */
  private secureDispatcher?: Agent;
  /** Held only by connections that opted out of TLS verification. */
  private insecureDispatcher?: Agent;
  /** Bearer tokens from the token-exchange flow, keyed by scope. */
  private readonly tokenCache = new Map<
    string,
    { token: string; expiresAt: number }
  >();
  /** Shared so concurrent requests prime once rather than racing. */
  private priming?: Promise<void>;

  constructor(
    private readonly connection: RegistryConnection,
    options: OCIClientOptions = {},
  ) {
    this.redactor = options.redactor ?? redactorForConnections([connection]);
    if (connection.insecure === true && connection.ca) {
      // The same refusal the config layer makes at startup, enforced here so a
      // programmatically constructed connection cannot combine them either: a
      // bundle to verify against and an opt-out of verification contradict
      // each other, and one of them is always a mistake. Checked before either
      // transport — injected or default — is selected.
      throw new RegistryError(
        `registry "${connection.name}" sets both ca and insecure: verify ` +
          `against the bundle or opt out of verification, not both`,
        undefined,
        connection.name,
      );
    }
    this.allowInsecure = connection.insecure === true;
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.cache = options.cache;

    // The client is where credentials turn into text: authorization headers
    // in error messages, token endpoints in priming failures, statuses beside
    // repository names. Whatever logger is injected, its lines leave redacted.
    const injectedLogger = options.logger;
    this.logger = injectedLogger
      ? {
          debug: (msg: string) =>
            injectedLogger.debug(this.redactor.redact(msg)),
          warn: (msg: string) => injectedLogger.warn(this.redactor.redact(msg)),
        }
      : undefined;

    const injected = options.fetch;
    const transport: FetchLike = async (url, init) => {
      if (injected) return this.followRedirects(injected, url, init);
      const { Agent, buildConnector, fetch: undiciFetch } = await loadUndici();
      return this.followRedirects(
        (next, request) => {
          const undiciRequest: UndiciRequestInit = { ...request };
          undiciRequest.dispatcher = this.pinnedDispatcher({
            Agent,
            buildConnector,
          });
          // undici's Response and the global Response are the same runtime shape;
          // their type declarations disagree only on ReadableStream variance.
          return undiciFetch(
            next,
            undiciRequest,
          ) as unknown as Promise<Response>;
        },
        url,
        init,
      );
    };

    this.fetchImpl = async (url, init) => {
      if (!this.allowInsecure) this.assertTransportAllowed(url);
      return transport(url, init);
    };

    if (this.allowInsecure) {
      this.logger?.warn(
        `[${connection.name}] insecure registry connection: TLS certificate ` +
          `verification is disabled and plain HTTP is allowed — local ` +
          `development only`,
      );
    }
  }

  get registryName(): string {
    return this.connection.name;
  }

  get credentialRedactor(): CredentialRedactor {
    return this.redactor;
  }

  private get base(): string {
    // Trim trailing slashes without a regex — the URL is configuration data, and
    // `replace(/\/+$/, '')` is a polynomial-time pattern on hostile input.
    let url = this.connection.url;
    while (url.endsWith('/')) url = url.slice(0, -1);
    return url;
  }

  // -------------------------------------------------------------------------
  // Transport trust
  // -------------------------------------------------------------------------

  /**
   * Refuse a URL that does not ask for verified HTTPS.
   *
   * Applies to the first request and to every redirect hop, so a redirect cannot
   * downgrade the transport after the initial check has passed.
   */
  private assertTransportAllowed(url: string): void {
    const protocol = transportProtocol(url);
    if (protocol !== 'https:') {
      throw new RegistryError(
        this.redactor.redact(
          `refused ${protocol ?? 'unparseable'} request to ${redactUrl(
            url,
          )}: ` +
            `registry connections verify TLS by default; set insecure: true on ` +
            `registry "${this.connection.name}" to allow this (local development only)`,
        ),
        undefined,
        this.connection.name,
      );
    }
  }

  /**
   * The dispatcher this connection's trust policy pins.
   *
   * Both dispatchers pin `rejectUnauthorized` explicitly; see the class
   * docblock. The verified one trusts the process's default root store, and a
   * connection with a `ca` bundle trusts that bundle *in addition*: a
   * registry behind a private CA can redirect to, or authenticate through, a
   * host whose certificate chains to the default roots — a CDN in front of
   * the registry, a separate auth host — without duplicating those roots
   * into the bundle. See `AdditiveTrustConnector` for how the two stores are
   * combined.
   */
  private pinnedDispatcher(
    undici: Pick<typeof import('undici'), 'Agent' | 'buildConnector'>,
  ): Agent {
    if (this.allowInsecure) {
      this.insecureDispatcher ??= new undici.Agent({
        connect: { rejectUnauthorized: false },
      });
      return this.insecureDispatcher;
    }
    this.secureDispatcher ??= new undici.Agent({
      connect: this.connection.ca
        ? createAdditiveTrustConnector(undici, { ca: this.connection.ca })
        : { rejectUnauthorized: true },
    });
    return this.secureDispatcher;
  }

  /**
   * Follow redirects by hand, for every transport.
   *
   * Automatic redirect following would let an HTTPS endpoint downgrade a
   * request to plain HTTP inside the transport, where the connection's trust
   * policy never sees it. Following manually applies the policy to every hop —
   * for injected transports as much as the default one — and drops credentials
   * when a redirect crosses origin, the same rule the fetch specification
   * applies, so a token issued for one registry is never silently presented to
   * another server.
   */
  private async followRedirects(
    send: (url: string, init: TransportInit) => Promise<Response>,
    url: string,
    init?: TransportInit,
  ): Promise<Response> {
    let current = url;
    let headers = init?.headers;
    for (let hop = 0; ; hop++) {
      checkDeadline(init?.signal);
      const res = await send(current, {
        ...init,
        headers,
        redirect: 'manual',
      });

      if (res.status < 300 || res.status > 399) return res;
      const location = res.headers.get('location');
      if (!location) return res;
      // S9382: release this response before the next dependent redirect request.
      await res.body?.cancel().catch(() => {}); // NOSONAR

      if (hop >= MAX_REDIRECT_HOPS) {
        throw new RegistryError(
          this.redactor.redact(
            `too many redirects following ${redactUrl(url)}: registry ` +
              `"${this.connection.name}" redirected more than ` +
              `${MAX_REDIRECT_HOPS} times`,
          ),
          undefined,
          this.connection.name,
        );
      }

      const target = new URL(location, current).toString();
      if (!this.allowInsecure) this.assertTransportAllowed(target);

      const crossOrigin = originOf(target) !== originOf(current);
      if (crossOrigin && headers) {
        headers = Object.fromEntries(
          Object.entries(headers).filter(
            ([name]) => name.toLowerCase() !== 'authorization',
          ),
        );
      }
      current = target;
    }
  }

  /**
   * Release transport resources held by this client.
   *
   * Verified and opted-out connections alike hold a dispatcher of their own;
   * both are closed, and a later request simply builds a fresh one.
   */
  async dispose(): Promise<void> {
    await Promise.allSettled([
      this.secureDispatcher?.close(),
      this.insecureDispatcher?.close(),
    ]);
    this.secureDispatcher = undefined;
    this.insecureDispatcher = undefined;
  }

  // -------------------------------------------------------------------------
  // Authentication
  // -------------------------------------------------------------------------

  /**
   * Parse a `WWW-Authenticate` challenge.
   *
   * Example: Bearer realm="https://auth.docker.io/token",service="registry.docker.io",
   *          scope="repository:library/nginx:pull"
   */
  static parseChallenge(header: string): AuthChallenge | undefined {
    const trimmed = header.trim();
    // Literal prefix test — `\s+(.*)`-style regexes are polynomial on hostile input.
    if (!/^Bearer /i.test(trimmed)) return undefined;

    const params = parseChallengeParams(trimmed.slice(7));
    return params.realm
      ? { realm: params.realm, service: params.service, scope: params.scope }
      : undefined;
  }

  private basicHeader(): string | undefined {
    const { auth } = this.connection;
    if (auth.type !== 'basic' || !auth.username) return undefined;
    const raw = `${auth.username}:${auth.password ?? ''}`;
    return `Basic ${Buffer.from(raw, 'utf8').toString('base64')}`;
  }

  /** Exchange credentials for a scoped bearer token, caching the result. */
  private async fetchBearerToken(
    challenge: AuthChallenge,
    deadline?: AbortSignal,
  ): Promise<string | undefined> {
    const cacheKey = challenge.scope ?? '<registry>';
    const cached = this.tokenCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.token;

    const url = new URL(challenge.realm);

    // The advertised realm host may be unreachable or wrong: a registry
    // configured as `localhost` but reached from inside a container, or — the
    // case that matters most — a registry behind a TLS-terminating proxy that
    // advertises its token endpoint on its internal plain-HTTP address. The
    // rewrite is opt-in because it changes where credentials are sent.
    if (this.connection.rewriteAuthRealmHost) {
      const target = new URL(this.base);
      // Rewrite when the host differs, or when the host matches but the realm
      // is plaintext while the registry itself is TLS — Quay behind a
      // TLS-terminating proxy advertises exactly that, with its public
      // hostname. Either way, the realm ends up aligned with the address the
      // registry was actually configured with. The protocol is only ever
      // rewritten upward here (http realm, https base) or alongside a host
      // rewrite; a TLS realm is never downgraded to plaintext on its own.
      if (
        url.host !== target.host ||
        (url.protocol === 'http:' && target.protocol === 'https:')
      ) {
        this.logger?.debug(
          `[${this.connection.name}] rewriting auth realm ${url.protocol}//${url.host} -> ${target.protocol}//${target.host}`,
        );
        url.protocol = target.protocol;
        // hostname and port are assigned separately, on purpose: assigning
        // `host` alone leaves a stale port from the advertised realm in place
        // (http://internal:8080 -> https://registry:8080), silently pointing
        // the credential-bearing exchange at the wrong endpoint.
        url.hostname = target.hostname;
        url.port = target.port;
      }
    }

    // The realm is advertised by the registry and is therefore untrusted input.
    // Refuse anything that is not plain HTTP(S) — a `file:` or `data:` realm
    // would direct the credential-bearing request somewhere it must never go —
    // and refuse a plaintext realm for an HTTPS registry, where sending Basic
    // credentials would leak them to a network observer.
    //
    // These checks run AFTER the opt-in rewrite above, deliberately: they must
    // validate the URL the credentials would actually be sent to, not the
    // unreachable internal address it replaces. Before the reorder, the
    // plain-HTTP-realm refusal fired first, which made `rewriteAuthRealmHost`
    // dead code for exactly the deployments it exists for (Quay behind a
    // TLS-terminating proxy) — the token exchange was refused and every
    // request failed 401.
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      this.logger?.warn(
        `[${this.connection.name}] refusing auth realm with protocol ` +
          `${url.protocol}`,
      );
      return undefined;
    }
    if (url.protocol === 'http:' && new URL(this.base).protocol === 'https:') {
      this.logger?.warn(
        `[${this.connection.name}] refusing non-TLS auth realm for an ` +
          `HTTPS registry`,
      );
      return undefined;
    }

    if (challenge.service) url.searchParams.set('service', challenge.service);
    if (challenge.scope) url.searchParams.set('scope', challenge.scope);

    const headers: Record<string, string> = { Accept: 'application/json' };
    const basic = this.basicHeader();
    if (basic) headers.Authorization = basic;

    const exchange = async (signal: AbortSignal | undefined) => {
      checkDeadline(signal);
      const res = await this.fetchImpl(url.toString(), { headers, signal });
      // Status only: the body may echo submitted credentials.
      if (!res.ok) {
        cancelBody(res.body);
        this.logger?.warn(
          `[${this.connection.name}] token exchange failed: ${res.status}`,
        );
        return undefined;
      }
      const bytes = await readBoundedBody(
        res,
        MAX_TOKEN_RESPONSE_BYTES,
        signal,
      );
      if (!bytes) return undefined;
      try {
        return JSON.parse(
          new TextDecoder('utf-8', { fatal: true }).decode(bytes),
        ) as {
          token?: unknown;
          access_token?: unknown;
          expires_in?: unknown;
        } | null;
      } catch {
        // Do not expose parse errors containing text from the token response.
        return undefined;
      }
    };
    const body = await (deadline
      ? exchange(deadline)
      : this.withTimeout(exchange));
    const token = body?.token ?? body?.access_token;
    if (
      typeof token !== 'string' ||
      token.length > MAX_BEARER_TOKEN_LENGTH ||
      !/^[A-Za-z0-9._~+/-]+=*$/.test(token)
    )
      return undefined;

    const previous = this.tokenCache.get(cacheKey);
    if (previous) {
      this.tokenCache.delete(cacheKey);
      this.releaseCachedToken(previous.token);
    }
    // Bound the cache before inserting: the key is the registry-controlled
    // challenge scope, so a registry returning a unique scope per response
    // could otherwise grow it without limit. Oldest entries go first, the
    // same eviction order MemoryDigestCache uses.
    while (this.tokenCache.size >= TOKEN_CACHE_MAX_ENTRIES) {
      const oldest = this.tokenCache.keys().next().value;
      if (oldest === undefined) break;
      const entry = this.tokenCache.get(oldest);
      this.tokenCache.delete(oldest);
      if (entry) this.releaseCachedToken(entry.token);
    }

    // Keep the cache conservative when the registry gives us no usable expiry.
    // The redactor uses a longer bound because the token may remain valid
    // beyond the cache lifetime and must stay protected while it is retained.
    const advertisedTtl = body?.expires_in;
    const hasUsableExpiry =
      typeof advertisedTtl === 'number' &&
      Number.isFinite(advertisedTtl) &&
      advertisedTtl > 0;
    const cacheTtl = hasUsableExpiry
      ? Math.min(advertisedTtl * 1000, MAX_RUNTIME_SECRET_TTL_MS)
      : DEFAULT_TOKEN_CACHE_TTL_MS;
    const redactionTtl = hasUsableExpiry ? cacheTtl : MAX_RUNTIME_SECRET_TTL_MS;
    // Registered the moment it exists: the token is a credential this process
    // holds, and every later log line or error message must recognise it.
    if (
      !this.redactor.addRuntimeSecret(token, redactionTtl, this.connection.name)
    ) {
      this.logger?.debug(
        `[${this.connection.name}] token is too short for runtime redaction`,
      );
    }
    this.tokenCache.set(cacheKey, {
      token,
      expiresAt: Date.now() + cacheTtl - 10_000,
    });
    return token;
  }

  private releaseCachedToken(token: string): void {
    for (const entry of this.tokenCache.values()) {
      if (entry.token === token) return;
    }
    this.redactor.releaseRuntimeSecret(token, this.connection.name);
  }

  private staticAuthHeader(): string | undefined {
    const { auth } = this.connection;
    if (auth.type === 'bearer' && auth.token) return `Bearer ${auth.token}`;
    if (auth.type === 'basic') return this.basicHeader();
    return undefined;
  }

  /**
   * Acquire a token before the first real request, priming from `/v2/`.
   *
   * Sent **anonymously**, on purpose. Quay's `/v2/` accepts Bearer tokens only:
   * presenting Basic credentials there earns `400 Invalid bearer token format` rather
   * than a challenge, and a 400 carries no `WWW-Authenticate` header to learn from — so
   * sending credentials eagerly is exactly what prevents this client from discovering
   * where to exchange them. Priming anonymously is what podman does.
   *
   * Registries are also inconsistent about *where* they challenge: Quay challenges on
   * `/v2/` but can answer a bare 401 with no challenge on repository paths, so a client
   * that waits to be challenged by its first real request may never learn the realm.
   *
   * Runs once per client; the result is shared by every later request.
   */
  private async primeAuth(): Promise<void> {
    if (!this.priming) {
      this.priming = (async () => {
        try {
          const res = await this.withTimeout(signal =>
            this.fetchImpl(`${this.base}/v2/`, {
              headers: {},
              signal,
            }),
          );
          cancelBody(res.body);
          if (res.status !== 401) return; // anonymous access, or an unexpected answer
          const header = res.headers.get('www-authenticate');
          const challenge = header
            ? OCIClient.parseChallenge(header)
            : undefined;
          // Drop the scope: priming only discovers the realm and service. Some
          // registries (GHCR) embed a placeholder scope ("repository:user/image:pull")
          // in the /v2/ challenge that fails token exchange. Real scopes come from
          // per-request 401 challenges.
          if (challenge)
            await this.fetchBearerToken({ ...challenge, scope: undefined });
        } catch (error) {
          // Priming is best effort. A registry that cannot be reached here will fail
          // the real request too, with a better message than this one could give.
          this.logger?.debug(
            `[${this.connection.name}] auth priming skipped: ${String(error)}`,
          );
        }
      })();
    }
    return this.priming;
  }

  /** A token acquired by priming, if any, regardless of scope. */
  private primedToken(): string | undefined {
    for (const entry of this.tokenCache.values()) {
      if (entry.expiresAt > Date.now()) return entry.token;
    }
    return undefined;
  }

  /**
   * Turn a request path or pagination link into the full URL to fetch,
   * refusing anything that points away from the configured registry.
   *
   * Two kinds of strings arrive here, trusted differently:
   *
   * 1. API paths the client itself builds (`/v2/...`). These are joined onto
   *    the configured base path by hand: a registry mounted under a sub-path
   *    (for example https://host.example.com/harbor-proxy) must keep that
   *    prefix, and the URL parser cannot be trusted to do this on its own,
   *    because a path starting with `/` restarts from the host's root. The
   *    registry would then answer 404 and the portal would show an empty
   *    catalog that looks legitimate. After parsing, client-built paths are
   *    also required to land inside the mount — a `..` segment could
   *    otherwise leave it while staying same-origin.
   *
   * 2. Pagination Link headers chosen by the registry, with `from` set to the
   *    URL of the page that carried them. These resolve the way the Link
   *    header specification requires: against that page. Registries behind
   *    sub-path proxies emit two legitimate root-relative shapes — the
   *    external prefix already included, or left off — so a root-relative
   *    link is used as-is when it already starts with the configured base
   *    path, and prefixed when it does not. Query-only links (`?last=...`)
   *    and page-relative ones resolve against the current page.
   *
   * A hostile registry controls the Link text, so anything that resolves to
   * a different origin than the configured registry is refused, and links
   * that try to swap the host outright (`//host/...`) are refused before they
   * are even parsed. The auth realm is the one exemption — it is fetched
   * separately, by design, since registries legitimately use separate auth
   * hosts.
   *
   * Refusals use fixed wording and name only the registry. The link text is
   * chosen by the registry, so echoing any of it would let a hostile registry
   * write whatever it likes into the portal's logs.
   */
  private resolveUrl(path: string, from?: string): string {
    let base: URL;
    try {
      base = new URL(this.base);
    } catch {
      // Unreachable through the config loader, which validates the URL at
      // startup — but a direct caller still deserves a refusal that names
      // the registry rather than a raw TypeError, and nothing from the URL
      // itself may be echoed into the message.
      throw new RegistryError(
        'refused unparseable request to (unparseable URL)',
        undefined,
        this.connection.name,
      );
    }
    // A link starting with `//` swaps the host outright. Refuse it before
    // parsing rather than neutralising it, so the attempt shows up as the
    // refusal it is.
    if (path.startsWith('//')) {
      throw new Error(
        `[${this.connection.name}] refusing pagination link that points ` +
          `away from the configured registry`,
      );
    }
    let target: URL;
    // Trim trailing slashes without a regex — same reasoning as the `base`
    // getter above.
    let basePath = base.pathname;
    while (basePath.endsWith('/')) basePath = basePath.slice(0, -1);
    try {
      if (path.startsWith('/')) {
        // Root-relative. Client-built API paths always need the mount
        // prefix. A registry-controlled link may already carry it (proxies
        // that emit the external path), so when `from` is set the prefix is
        // only added when missing — doubling it would request a path the
        // registry answers with 404, which reads as a short result list.
        const carriesPrefix =
          from !== undefined && path.startsWith(`${basePath}/`);
        const reference = carriesPrefix ? path : `${basePath}${path}`;
        target = new URL(reference, base);
      } else {
        // Everything else — query-only, page-relative, or an absolute URL —
        // resolves against the page that carried the link (or the mount
        // root; client-built paths are always root-relative). An absolute
        // URL parses to itself, whatever scheme it names, and the origin
        // check below refuses the foreign ones.
        const referenceBase = from ?? `${base.origin}${basePath}/`;
        target = new URL(path, referenceBase);
      }
    } catch {
      throw new Error(
        `[${this.connection.name}] refusing to follow malformed pagination link`,
      );
    }
    if (target.origin !== base.origin) {
      throw new Error(
        `[${this.connection.name}] refusing pagination link that points ` +
          `away from the configured registry`,
      );
    }
    // Client-built paths (no `from`) are this client's own constants, and
    // they must land inside the configured mount — a `..` segment or a
    // non-root-relative path could otherwise slip outside it while staying
    // same-origin. Registry-controlled links keep the origin-only rule
    // above: a same-origin link outside the mount is followed by design,
    // since registries legitimately serve some endpoints elsewhere under
    // the same host.
    if (from === undefined && basePath !== '') {
      const insideMount =
        target.pathname === basePath ||
        target.pathname.startsWith(`${basePath}/`);
      if (!insideMount) {
        throw new Error(
          `[${this.connection.name}] refusing request path that leaves ` +
            `the configured registry path`,
        );
      }
    }
    return target.toString();
  }

  /**
   * Issue a request, transparently handling a 401 bearer challenge.
   *
   * Registries differ in whether they challenge per-endpoint or per-scope, so the retry
   * is driven by the challenge the server actually sends rather than assumed up front.
   */
  async request(
    path: string,
    init: {
      method?: string;
      headers?: Record<string, string>;
      /** The page a pagination Link was taken from, if `path` is one. */
      from?: string;
    } = {},
  ): Promise<Response> {
    const { from, ...rest } = init;
    return this.requestUrl(this.resolveUrl(path, from), rest);
  }
  /** Read a JSON page body, bounded by maxBytes. Throws RegistryError on
   * body-read failure, page-size overflow, non-UTF-8 bytes, or JSON parse
   * failure - a page the client cannot read must never look like an empty
   * one to the caller, or an incomplete inventory would be treated as
   * complete. Rejects responses without a body stream (no res.text()
   * fallback - it cannot bound the read) and normalizes decode failures
   * into RegistryError so registry-controlled error text never escapes.
   * Callers that tolerate unavailable listings (404/401/403 fallback
   * paths) check res.ok/res.status before reaching this method. */
  private async readBoundedJson(
    res: Response,
    maxBytes: number,
  ): Promise<unknown> {
    // Standard fetch guarantees a body stream; a missing one means the
    // response is not what the caller thinks it is. Reject rather than
    // fall back to res.text(): that path cannot bound the read and only
    // checks characters after the fact.
    if (!res.body) {
      throw new RegistryError(
        'registry page body was not readable',
        res.status,
        this.connection.name,
      );
    }
    let bytes: Buffer | undefined;
    try {
      bytes = await readBoundedBody(res, maxBytes);
    } catch {
      // Stream failures (network reset, decompression error, abort)
      // must surface as RegistryError with a fixed message: the raw
      // error text can be influenced by the transport and must not
      // leak into discovery diagnostics.
      throw new RegistryError(
        'registry page body could not be read',
        res.status,
        this.connection.name,
      );
    }
    if (bytes === undefined) {
      throw new RegistryError(
        'registry page body exceeded the read limit',
        res.status,
        this.connection.name,
      );
    }
    let text: string;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      throw new RegistryError(
        'registry page body was not valid UTF-8',
        res.status,
        this.connection.name,
      );
    }
    try {
      return JSON.parse(text);
    } catch (error) {
      throw new RegistryError(
        `registry page body failed to parse: ${
          error instanceof Error ? error.name : 'unknown'
        }`,
        res.status,
        this.connection.name,
      );
    }
  }

  private async requestBounded(
    path: string,
    headers: Record<string, string>,
    maxBytes: number,
  ): Promise<{ res: Response; bytes?: Buffer }> {
    // Shared priming has its own deadline. Keep this read's deadline active
    // across the request, any scoped token exchange and retry, and the body.
    await this.primeAuth();
    return this.withTimeout(async signal => {
      const res = await this.requestUrl(
        this.resolveUrl(path),
        { headers },
        signal,
      );
      // Non-200 responses are never streamed by bounded callers: a 206 or
      // 204 body would burn the read budget or stall until timeout.
      // Cancel and return; callers classify by status alone.
      // Non-200 responses are never streamed by bounded callers: a 206 or
      // 204 body would burn the read budget or stall until timeout.
      // Cancel and return; callers classify by status alone.
      if (res.status !== 200) {
        cancelBody(res.body);
        return { res, bytes: undefined };
      }
      return {
        res,
        bytes: await readBoundedBody(res, maxBytes, signal),
      };
    });
  }

  /**
   * Issue a request against an already-resolved URL. The pagination loops
   * resolve each page's URL themselves — so the next Link can be resolved
   * against it — and come here directly; everything else goes through
   * `request`.
   */
  private async requestUrl(
    url: string,
    init: { method?: string; headers?: Record<string, string> },
    deadline?: AbortSignal,
  ): Promise<Response> {
    const headers: Record<string, string> = { ...init.headers };
    const send = (authHeaders: Record<string, string>) => {
      const run = (signal?: AbortSignal) => {
        checkDeadline(signal);
        return this.fetchImpl(url, { ...init, headers: authHeaders, signal });
      };
      return deadline ? run(deadline) : this.withTimeout(run);
    };

    await this.primeAuth();

    // A primed bearer token wins over static credentials: a registry that issued one
    // is a registry that wants to be addressed with it.
    const primed = this.primedToken();
    const staticAuth = primed ? `Bearer ${primed}` : this.staticAuthHeader();
    if (staticAuth) headers.Authorization = staticAuth;

    const res = await send(headers);

    if (res.status === 401) {
      const challengeHeader = res.headers.get('www-authenticate');
      const challenge = challengeHeader
        ? OCIClient.parseChallenge(challengeHeader)
        : undefined;
      if (challenge) {
        // Bounded callers discard failed response bodies, so release them before
        // the dependent exchange. Ordinary callers may still need to read this
        // response if token exchange does not produce a usable token.
        if (deadline) cancelBody(res.body);
        const token = await this.fetchBearerToken(challenge, deadline);
        if (token) {
          // Keep the original response readable until a retry can replace it.
          if (!deadline) cancelBody(res.body);
          return send({ ...headers, Authorization: `Bearer ${token}` });
        }
      }
    }
    return res;
  }

  /**
   * Run a request under a timeout.
   *
   * `AbortSignal.timeout` is not universally available — notably absent under jsdom —
   * so fall back to an explicit controller. The timer is always cleared, otherwise a
   * long-lived sync would accumulate pending handles.
   */
  private async withTimeout<T>(
    run: (signal: AbortSignal | undefined) => Promise<T>,
  ): Promise<T> {
    if (
      typeof AbortSignal !== 'undefined' &&
      typeof AbortSignal.timeout === 'function'
    ) {
      return run(AbortSignal.timeout(this.timeoutMs));
    }
    if (typeof AbortController === 'undefined') {
      return run(undefined);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await run(controller.signal);
    } finally {
      clearTimeout(timer);
    }
  }

  // -------------------------------------------------------------------------
  // Distribution v2 endpoints
  // -------------------------------------------------------------------------

  /**
   * Issue a request *without* the 401 retry.
   *
   * Needed by capability probing, which has to observe the authentication challenge
   * itself. `request()` transparently satisfies the challenge and returns the retried
   * response, by which point the `WWW-Authenticate` header is gone.
   */
  async rawRequest(
    path: string,
    init: {
      method?: string;
      headers?: Record<string, string>;
      /** Set false to send no credentials — required when observing a challenge. */
      auth?: boolean;
    } = {},
  ): Promise<Response> {
    const url = this.resolveUrl(path);
    const headers: Record<string, string> = { ...init.headers };
    const staticAuth =
      init.auth === false ? undefined : this.staticAuthHeader();
    if (staticAuth) headers.Authorization = staticAuth;
    return this.withTimeout(signal =>
      this.fetchImpl(url, { ...init, headers, signal }),
    );
  }

  /**
   * `GET /v2/` — the API version check, and the endpoint that advertises the auth
   * scheme. Uses `rawRequest` so the challenge survives for the caller to inspect.
   */
  async ping(): Promise<{ ok: boolean; status: number; challenge?: string }> {
    // Anonymously, on purpose. This call exists to observe the authentication
    // challenge, and presenting credentials is precisely what suppresses it: Quay
    // answers Basic-on-/v2/ with `400 Invalid bearer token format` and no
    // WWW-Authenticate header, so a probe that authenticates learns nothing and
    // reports the registry as anonymous.
    const res = await this.rawRequest('/v2/', { auth: false });
    return {
      ok: res.ok || res.status === 401,
      status: res.status,
      challenge: res.headers.get('www-authenticate') ?? undefined,
    };
  }

  /**
   * Whether `GET /v2/_catalog` is actually served.
   *
   * This cannot be inferred from an empty enumeration: a disabled catalog and an empty
   * one both yield zero repositories. Only the status code distinguishes them.
   */
  async supportsCatalog(): Promise<boolean> {
    const res = await this.request('/v2/_catalog?n=1', {
      headers: { Accept: 'application/json' },
    });
    return res.ok;
  }

  /**
   * `GET /v2/_catalog` — repository enumeration. Frequently disabled on hosted
   * registries, so callers must tolerate an empty result and fall back to a configured
   * repository list. Strict callers must consume the entire iterator before
   * treating the inventory as complete.
   */
  listRepositories(
    pageSize = 100,
    options: RegistryDiscoveryOptions = {},
  ): AsyncGenerator<string> {
    return this.listInventoryNames(
      `/v2/_catalog?n=${pageSize}`,
      'repositories',
      options.strict === true,
    );
  }

  /**
   * `GET /v2/{name}/tags/list`, following Link-header pagination. In strict
   * mode an unavailable page is an error, including an initial 404.
   */
  listTags(
    repository: string,
    pageSize = 100,
    options: RegistryDiscoveryOptions = {},
  ): AsyncGenerator<string> {
    return this.listInventoryNames(
      `/v2/${repository}/tags/list?n=${pageSize}`,
      'tags',
      options.strict === true,
      repository,
    );
  }

  private async *listInventoryNames(
    path: string,
    field: 'repositories' | 'tags',
    strict: boolean,
    repository?: string,
  ): AsyncGenerator<string> {
    const listing =
      repository === undefined
        ? 'catalog listing'
        : `tag listing failed for ${logSafeText(repository)}`;
    for await (const res of this.registryPages(
      path,
      'application/json',
      strict,
    )) {
      if (strict ? res.status !== 200 : !res.ok) {
        const catalogUnavailable =
          field === 'repositories' && [401, 403].includes(res.status);
        if (!strict && (res.status === 404 || catalogUnavailable)) return;
        const message =
          field === 'repositories'
            ? `${listing} failed: ${res.status}`
            : `${listing}: ${res.status}`;
        throw new RegistryError(
          this.redactor.redact(message),
          res.status,
          this.connection.name,
        );
      }
      if (strict) {
        const body: unknown = await this.readBoundedJson(
          res,
          MAX_INVENTORY_PAGE_BYTES,
        );
        const names = readInventoryNames(body, field, repository);
        if (!names) {
          throw new RegistryError(
            field === 'tags'
              ? 'tag listing returned an invalid response'
              : 'catalog listing returned an invalid response',
            res.status,
            this.connection.name,
          );
        }
        yield* names;
      } else {
        // Non-strict stays lax about validation, but never about
        // failures: a page that cannot be read or parsed throws so the
        // caller sees an incomplete inventory, never an empty page
        // silently swallowed mid-pagination.
        const body = (await this.readBoundedJson(
          res,
          MAX_INVENTORY_PAGE_BYTES,
        )) as Partial<Record<typeof field, string[] | null>>;
        // null (or a non-object) page is not an empty page: a listing
        // that parsed to null means the registry sent malformed JSON,
        // and dropping it would truncate discovery silently.
        if (body === null || typeof body !== 'object') {
          throw new RegistryError(
            'registry page body was not a JSON object',
            res.status,
            this.connection.name,
          );
        }
        yield* body[field] ?? [];
      }
    }
  }

  private async *registryPages(
    initialPath: string,
    accept: string,
    strict: boolean,
  ): AsyncGenerator<Response> {
    let pageUrl: string | undefined;
    let path: string | undefined = initialPath;
    const visited = new Set<string>();
    let pages = 0;
    while (path) {
      if (pages >= MAX_INVENTORY_PAGES) {
        throw new RegistryError(
          'registry pagination exceeded the page limit',
          undefined,
          this.connection.name,
        );
      }
      pages += 1;
      // A continuation resolves against the page that supplied the link.
      const url = this.resolveUrl(path, pageUrl);
      if (strict && pageUrl) {
        const previous = new URL(pageUrl);
        const next = new URL(url);
        if (
          previous.origin !== next.origin ||
          previous.pathname !== next.pathname ||
          next.hash ||
          visited.has(url)
        ) {
          throw new RegistryError('registry pagination did not advance');
        }
      }
      if (strict) visited.add(url);
      const res = await this.requestUrl(url, { headers: { Accept: accept } });
      yield res;
      if (!res.ok) return;
      pageUrl = url;
      const link = res.headers.get('link');
      path = nextLink(link, strict);
      if (strict && link && !path) {
        throw new RegistryError('registry pagination link is invalid');
      }
    }
  }

  /**
   * `HEAD /v2/{name}/manifests/{ref}` — resolve a reference to its immutable digest
   * without transferring the manifest. This is the cheap primitive drift detection
   * polls with.
   */
  async headManifest(
    repository: string,
    reference: string,
    options: RegistryDiscoveryOptions & { strict: true },
  ): Promise<ManifestHead & { digest: string }>;
  async headManifest(
    repository: string,
    reference: string,
    options?: RegistryDiscoveryOptions,
  ): Promise<ManifestHead>;
  async headManifest(
    repository: string,
    reference: string,
    options: RegistryDiscoveryOptions = {},
  ): Promise<ManifestHead> {
    const res = await this.request(`/v2/${repository}/manifests/${reference}`, {
      method: 'HEAD',
      headers: { Accept: MANIFEST_ACCEPT },
    });
    const digest = res.headers.get('docker-content-digest') ?? undefined;
    if (options.strict && (res.status !== 200 || !isOciDigest(digest))) {
      throw new RegistryError(
        'manifest HEAD did not return a valid digest',
        res.status,
        this.connection.name,
      );
    }
    const date = options.strict ? res.headers.get('last-modified') : null;
    const modified = new Date(date === null ? Number.NaN : Date.parse(date));
    const lastModified =
      Number.isFinite(modified.getTime()) && modified.toUTCString() === date
        ? modified.toISOString()
        : undefined;
    return {
      digest,
      mediaType: res.headers.get('content-type') ?? undefined,
      status: res.status,
      ...(lastModified && { lastModified }),
    };
  }

  /**
   * `GET /v2/{name}/manifests/{ref}` — resolve a reference to a full artifact.
   *
   * Cached only when the reference is a digest. Resolving a *tag* must always hit the
   * registry: that lookup is exactly how tag movement is detected.
   * A byte limit requires a SHA-256 or SHA-512 reference and verifies the body
   * against it, bypassing the unverified discovery cache.
   */
  async getManifest(
    repository: string,
    reference: string,
    options?: { maxBytes: number },
  ): Promise<ResolvedArtifact> {
    if (
      options &&
      (!isVerifiedOciDigest(reference) ||
        !Number.isSafeInteger(options.maxBytes) ||
        options.maxBytes < 0)
    ) {
      throw new RegistryError(
        'bounded manifest reads require a verified digest and safe byte limit',
        undefined,
        this.connection.name,
      );
    }
    const byDigest = reference.startsWith('sha256:') || isOciDigest(reference);
    // Bounded reads verify the original bytes against the requested digest.
    // The ordinary discovery cache contains parsed data, not verified bytes.
    const key =
      byDigest && !options
        ? digestKey(this.connection.name, repository, 'manifest', reference)
        : undefined;

    if (key) {
      const cached = this.cache?.get<ResolvedArtifact>(key);
      if (cached) return cached;
    }

    const path = `/v2/${repository}/manifests/${reference}`;
    const headers = { Accept: MANIFEST_ACCEPT };
    const { res, bytes } = options
      ? await this.requestBounded(path, headers, options.maxBytes)
      : { res: await this.request(path, { headers }), bytes: undefined };
    if (!res.ok) {
      throw new RegistryError(
        this.redactor.redact(
          `manifest fetch failed for ${logSafeText(repository)}:${logSafeText(
            reference,
          )}: ${res.status}`,
        ),
        res.status,
        this.connection.name,
      );
    }

    let raw: string;
    if (options) {
      if (res.status !== 200) {
        // Bounded reads verify exact bytes: a non-200 body has no
        // meaningful digest to verify. Treat as a fetch failure so
        // callers mark the scan incomplete, never skip-and-complete.
        throw new RegistryError(
          this.redactor.redact(
            `manifest fetch failed for ${logSafeText(repository)}:${logSafeText(
              reference,
            )}: ${res.status}`,
          ),
          res.status,
          this.connection.name,
        );
      }
      if (!bytes || !matchesDigest(bytes, reference)) {
        throw new RegistryVerificationError(
          'bounded manifest read failed',
          this.connection.name,
        );
      }
      try {
        raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      } catch {
        // Verified bytes that are not UTF-8: corrupt registry data.
        throw new RegistryVerificationError(
          'bounded manifest bytes are not valid UTF-8',
          this.connection.name,
        );
      }
    } else {
      raw = await res.text();
    }
    let manifest: Manifest;
    try {
      manifest = JSON.parse(raw) as Manifest;
    } catch (error) {
      // Bytes verified against the digest but not usable JSON: the
      // registry pinned garbage under a real digest. Corrupt data,
      // not a transport failure.
      throw new RegistryVerificationError(
        `manifest bytes failed to parse: ${
          error instanceof Error ? error.name : 'unknown'
        }`,
        this.connection.name,
      );
    }
    if (
      manifest === null ||
      typeof manifest !== 'object' ||
      Array.isArray(manifest)
    ) {
      // Verified bytes that are not a JSON object: corrupt
      // registry data, not a transport failure.
      throw new RegistryVerificationError(
        'manifest bytes are not a JSON object',
        this.connection.name,
      );
    }
    // Prefer the registry's digest header; fall back to the reference when it is
    // already a digest. Computing it locally would need a hash of the exact bytes.
    const digest =
      res.headers.get('docker-content-digest') ?? (byDigest ? reference : '');

    const resolved: ResolvedArtifact = {
      registry: this.connection.name,
      repository,
      reference,
      digest,
      mediaType:
        res.headers.get('content-type') ??
        manifest.mediaType ??
        MediaTypes.ociManifest,
      manifest,
      size: raw.length,
    };
    if (key) this.cache?.set(key, resolved, raw.length);
    return resolved;
  }

  /**
   * Fetch and parse an image config blob.
   *
   * This is where OCI image labels live. Reading them costs one GET plus a parse *per
   * manifest* — the dominant per-image fetch cost in enumeration. Config blobs are
   * immutable by digest, so results can be cached permanently against that digest,
   * which turns a per-sync cost into a one-off per image version.
   */
  async getConfigBlob(
    repository: string,
    configDescriptor: Descriptor,
  ): Promise<ImageConfig | undefined> {
    const key = digestKey(
      this.connection.name,
      repository,
      'config',
      configDescriptor.digest,
    );
    const cached = this.cache?.get<ImageConfig>(key);
    if (cached) return cached;

    const res = await this.request(
      `/v2/${repository}/blobs/${configDescriptor.digest}`,
      { headers: { Accept: configDescriptor.mediaType } },
    );
    if (!res.ok) {
      this.logger?.debug(
        `[${this.connection.name}] config blob ${configDescriptor.digest} → ${res.status}`,
      );
      return undefined;
    }
    try {
      const config = (await res.json()) as ImageConfig;
      this.cache?.set(key, config, configDescriptor.size ?? 0);
      return config;
    } catch {
      return undefined;
    }
  }

  /**
   * `GET /v2/{name}/referrers/{digest}` — OCI 1.1 referrers.
   *
   * Registries that predate OCI 1.1 return 404. The spec defines a fallback where
   * referrers are published under a tag derived from the subject digest
   * (`sha256-<hex>`), so that is attempted before giving up. Callers distinguish the
   * two via the capability profile.
   */
  async getReferrers(
    repository: string,
    digest: string,
    artifactType?: string,
  ): Promise<{
    referrers: Descriptor[];
    via: 'native' | 'tag-fallback' | 'none';
  }> {
    const query = artifactType
      ? `?artifactType=${encodeURIComponent(artifactType)}`
      : '';
    const res = await this.request(
      `/v2/${repository}/referrers/${digest}${query}`,
      {
        headers: { Accept: MediaTypes.ociIndex },
      },
    );

    if (res.ok) {
      const index = (await res.json()) as { manifests?: Descriptor[] };
      return { referrers: index.manifests ?? [], via: 'native' };
    }

    await res.body?.cancel?.().catch(() => {}); // NOSONAR

    // Fallback tag schema: sha256:abc… → sha256-abc…
    const fallbackTag = digest.replace(':', '-');
    try {
      const artifact = await this.getManifest(repository, fallbackTag);
      if (isIndex(artifact.manifest)) {
        return { referrers: artifact.manifest.manifests, via: 'tag-fallback' };
      }
    } catch {
      // No fallback tag — the registry genuinely has no referrers for this subject.
    }
    return { referrers: [], via: 'none' };
  }

  /**
   * Inspect the available OCI and Cosign discovery mechanisms for an indexed
   * digest. Supply the complete repository tag set, including attachment tags.
   * Evidence identifies signature artifacts without fetching signature payloads.
   */
  async inspectReferrersAndSigning(
    repository: string,
    digest: string,
    completeTags: ReadonlySet<string>,
  ): Promise<{ referrers: Descriptor[]; signing: SigningObservation }> {
    const fallbackTag =
      digest.startsWith('sha256:') && isOciDigest(digest)
        ? digest.replace(':', '-')
        : undefined;
    const [oci, cosign] = await Promise.all([
      this.discoverReferrers(repository, digest, fallbackTag),
      this.discoverTaggedSignature(repository, fallbackTag, completeTags),
    ]);
    const outcomes = [oci.outcome, cosign];
    let state: SigningObservation['state'] = 'undetermined';
    if (outcomes.includes('found')) state = 'signed';
    else if (outcomes.every(outcome => outcome === 'absent'))
      state = 'not-signed';
    return {
      referrers: oci.referrers,
      signing: {
        state,
        observedAt: new Date().toISOString(),
        mechanisms: [
          { mechanism: 'oci-referrers', outcome: oci.outcome },
          { mechanism: 'cosign-signature-tag', outcome: cosign },
        ],
      },
    };
  }

  private async discoverReferrers(
    repository: string,
    digest: string,
    fallbackTag: string | undefined,
  ): Promise<ReferrerDiscovery> {
    if (!isOciDigest(digest)) return { referrers: [], outcome: 'unavailable' };
    const referrers: Descriptor[] = [];
    let first = true;
    try {
      const path = `/v2/${repository}/referrers/${digest}`;
      for await (const response of this.registryPages(
        path,
        MediaTypes.ociIndex,
        true,
      )) {
        if (!response.ok) await response.body?.cancel?.().catch(() => {}); // NOSONAR
        if (first && [404, 405, 501].includes(response.status)) {
          if (response.status !== 404 || !fallbackTag) {
            return { referrers: [], outcome: 'unavailable' };
          }
          // OCI requires this fallback after an initial native 404. A registry
          // may resolve the fallback manifest without listing its tag.
          const artifact = await this.getManifest(
            repository,
            fallbackTag,
          ).catch((error: unknown) => {
            if (error instanceof RegistryError && error.status === 404) {
              return undefined;
            }
            throw error;
          });
          if (!artifact) return { referrers: [], outcome: 'unavailable' };
          const index = readReferrerIndex(artifact.manifest);
          return index
            ? { referrers: index, outcome: referrerSigningOutcome(index) }
            : { referrers: [], outcome: 'failed' };
        }
        if (response.status !== 200)
          return { referrers: [], outcome: 'failed' };
        const page = readReferrerIndex(await response.json());
        if (!page) return { referrers: [], outcome: 'failed' };
        for (const descriptor of page) referrers.push(descriptor);
        first = false;
      }
      return { referrers, outcome: referrerSigningOutcome(referrers) };
    } catch {
      return { referrers: [], outcome: 'failed' };
    }
  }

  private async discoverTaggedSignature(
    repository: string,
    fallbackTag: string | undefined,
    completeTags: ReadonlySet<string>,
  ): Promise<SigningEvidence['outcome']> {
    if (!fallbackTag) return 'unavailable';
    const signatureTag = `${fallbackTag}.sig`;
    if (!completeTags.has(signatureTag)) return 'absent';
    try {
      const artifact = await this.getManifest(repository, signatureTag);
      return taggedSignatureOutcome(artifact.manifest);
    } catch {
      return 'failed';
    }
  }

  /** Fetch a referrer's payload — used to read a build-time content manifest. */
  async getReferrerPayload(
    repository: string,
    descriptor: Descriptor,
  ): Promise<unknown> {
    const artifact = await this.getManifest(
      repository,
      descriptor.digest,
    ).catch(() => undefined);
    if (!artifact || isIndex(artifact.manifest)) return undefined;

    const layer = artifact.manifest.layers?.[0];
    if (!layer) return undefined;

    const res = await this.request(`/v2/${repository}/blobs/${layer.digest}`, {
      headers: { Accept: layer.mediaType },
    });
    if (!res.ok) return undefined;
    try {
      return await res.json();
    } catch {
      return undefined;
    }
  }

  /**
   * Fetch a blob by digest, cached.
   *
   * Used for layer payloads such as the content manifest. Immutable by digest, so an
   * unchanged image never re-downloads its 374 KB inventory on a later sync.
   * A byte limit bypasses the cache and verifies both size and digest.
   */
  async getBlob(
    repository: string,
    descriptor: Descriptor,
    options?: { maxBytes: number },
  ): Promise<Buffer | undefined> {
    if (
      options &&
      (!Number.isSafeInteger(descriptor.size) ||
        descriptor.size < 0 ||
        descriptor.size > options.maxBytes ||
        !isOciDigest(descriptor.digest))
    )
      return undefined;
    // The descriptor is registry controlled. Refuse to download anything
    // beyond a sane bound before it can exhaust memory.
    if (descriptor.size !== undefined && descriptor.size > MAX_BLOB_BYTES) {
      this.logger?.warn(
        `[${this.connection.name}] refusing blob ${descriptor.digest}: ` +
          `declared size ${descriptor.size} exceeds ${MAX_BLOB_BYTES} bytes`,
      );
      return undefined;
    }
    const key = digestKey(
      this.connection.name,
      repository,
      'blob',
      descriptor.digest,
    );
    const cached = options ? undefined : this.cache?.get<Buffer>(key);
    if (cached) return cached;

    const path = `/v2/${repository}/blobs/${descriptor.digest}`;
    const headers = { Accept: descriptor.mediaType };
    const { res, bytes } = options
      ? await this.requestBounded(path, headers, descriptor.size)
      : { res: await this.request(path, { headers }), bytes: undefined };
    if (!res.ok) return undefined;
    if (options) {
      if (res.status !== 200) return undefined;
      // Verification failure is registry data corruption: distinguishable
      // from transport failure (undefined) so callers can skip the artifact
      // instead of marking the scan incomplete.
      if (bytes === undefined || bytes.length !== descriptor.size)
        throw new RegistryVerificationError(
          'bounded blob read failed: size mismatch',
          this.connection.name,
        );
      if (!matchesDigest(bytes, descriptor.digest))
        throw new RegistryVerificationError(
          'bounded blob read failed: digest mismatch',
          this.connection.name,
        );
      return bytes;
    }

    const buffer = Buffer.from(await res.arrayBuffer());
    this.cache?.set(key, buffer, buffer.length);
    return buffer;
  }

  /** Build a pull reference a user can hand to podman. Portal never proxies this. */
  pullReference(ref: ArtifactRef): string {
    const host = this.pullHost();
    const byDigest =
      ref.reference.startsWith('sha256:') || isOciDigest(ref.reference);
    const sep = byDigest ? '@' : ':';
    return `${host}/${ref.repository}${sep}${ref.reference}`;
  }

  /**
   * Host and path of the configured registry, credentials removed.
   *
   * A pull reference is published — into API responses and catalog
   * annotations — so userinfo embedded in the configured URL must not
   * survive into it.
   */
  private pullHost(): string {
    try {
      const parsed = new URL(this.base);
      let pathname = parsed.pathname === '/' ? '' : parsed.pathname;
      while (pathname.endsWith('/')) pathname = pathname.slice(0, -1);
      return `${parsed.host}${pathname}`;
    } catch {
      return '(unparseable URL)';
    }
  }
}

/** Extract the `rel="next"` target from a Link header, per RFC 5988. */
export function nextLink(
  header: string | null,
  strict = false,
): string | undefined {
  if (!header) return undefined;
  let next: string | undefined;
  for (const part of header.split(',')) {
    const trimmed = part.trim();
    if (!trimmed.startsWith('<')) continue;
    const close = trimmed.indexOf('>');
    if (close < 0) continue;
    const target = trimmed.slice(1, close);
    // Remaining segments are `;`-separated parameters; `rel` may be a
    // space-separated list. Scanned manually — the value is registry
    // controlled, and backtracking regexes are polynomial on hostile input.
    for (const param of trimmed.slice(close + 1).split(';')) {
      const eq = param.indexOf('=');
      if (eq < 0) continue;
      if (param.slice(0, eq).trim().toLowerCase() !== 'rel') continue;
      let value = param.slice(eq + 1).trim();
      if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
        value = value.slice(1, -1);
      }
      if (!value.toLowerCase().split(' ').includes('next')) continue;
      if (!strict) return target;
      if (next !== undefined || !target) {
        throw new RegistryError('registry pagination link is invalid');
      }
      next = target;
    }
  }
  return next;
}

/**
 * The transport a URL asks for, per the URL parser — the only authority that
 * matters. A string pattern is bypassable by spelling: `http:\\host` and other
 * variants parse to plain HTTP. Unparseable URLs never get a transport at all.
 */
function transportProtocol(url: string): string | undefined {
  try {
    return new URL(url).protocol;
  } catch {
    return undefined;
  }
}

/** A URL's origin, or a placeholder when it does not parse. */
function originOf(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return '(unparseable URL)';
  }
}

/**
 * A URL safe for error text: userinfo masked, query and fragment dropped.
 *
 * Userinfo, query, and fragment can each carry a secret, and errors are
 * logged. The URL parser is the authority on which part is which — string
 * surgery is bypassable by spelling. Unparseable URLs are reduced to a
 * placeholder rather than echoed.
 */
function redactUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const userinfo = parsed.username || parsed.password ? '***@' : '';
    return `${parsed.protocol}//${userinfo}${parsed.host}${parsed.pathname}`;
  } catch {
    return '(unparseable URL)';
  }
}
