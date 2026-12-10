import "server-only";

/**
 * Client Odoo External API — exécuté UNIQUEMENT côté serveur.
 *
 * Deux transports :
 *  - "jsonrpc" (défaut, demandé par le cahier des charges) : POST /jsonrpc,
 *    service "common" pour l'authentification, "object.execute_kw" pour les appels ORM.
 *  - "json2" (Odoo 19+) : POST /json/2/<model>/<method> avec la clé API en Bearer.
 *    Odoo a annoncé la dépréciation de /jsonrpc au profit de JSON-2 : ce mode permet
 *    de basculer sans toucher au code métier (variable ODOO_API_MODE).
 *
 * Toutes les méthodes publiques font 3 tentatives (backoff exponentiel) sur les erreurs
 * réseau / HTTP 5xx / 429. Les erreurs métier Odoo (droits, validation) ne sont PAS
 * rejouées : les rejouer ne changerait rien et pourrait créer des doublons.
 */

export type OdooDomainLeaf = [string, string, unknown];
export type OdooDomain = Array<OdooDomainLeaf | "|" | "&" | "!">;
export type OdooMany2one = [number, string] | false;

type OdooConfig = {
  url: string;
  db: string;
  username: string;
  apiKey: string;
  mode: "jsonrpc" | "json2";
};

export class OdooError extends Error {
  constructor(
    message: string,
    /** Erreur métier côté Odoo (non rejouable) vs erreur transport (rejouable). */
    public readonly retryable: boolean,
    public readonly odooData?: unknown,
  ) {
    super(message);
    this.name = "OdooError";
  }
}

const MAX_ATTEMPTS = 3;
const REQUEST_TIMEOUT_MS = 30_000;

export function normalizeOdooUrl(raw: string | undefined): string | undefined {
  const v = raw?.trim();
  if (!v) return undefined;
  try {
    const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    return u.origin;
  } catch {
    return v.replace(/\/+$/, "");
  }
}

/**
 * Nom de la base Odoo. Erreur fréquente : coller l'adresse (« https://magicparc.odoo.com/odoo »)
 * au lieu du nom ; sur Odoo Online le nom est alors le sous-domaine (« magicparc »).
 */
export function normalizeOdooDb(raw: string | undefined): string | undefined {
  const v = raw?.trim();
  if (!v) return undefined;
  if (!/[/:]|\.odoo\.com/i.test(v)) return v;
  try {
    const host = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`).hostname;
    const m = host.match(/^([^.]+)\.odoo\.com$/i);
    return m ? m[1] : v;
  } catch {
    return v;
  }
}

function readConfig(): OdooConfig {
  // Adresse de base uniquement : on retire /odoo, /web, /jsonrpc… souvent copiés depuis le navigateur
  // (ex. « https://magicparc.odoo.com/odoo » → « https://magicparc.odoo.com »).
  const url = normalizeOdooUrl(process.env.ODOO_URL);
  const db = normalizeOdooDb(process.env.ODOO_DB);
  const username = process.env.ODOO_USERNAME;
  const apiKey = process.env.ODOO_API_KEY;
  const missing = Object.entries({ ODOO_URL: url, ODOO_DB: db, ODOO_USERNAME: username, ODOO_API_KEY: apiKey })
    .filter(([, v]) => !v)
    .map(([k]) => k);
  if (missing.length) {
    throw new OdooError(`Configuration Odoo incomplète : ${missing.join(", ")}`, false);
  }
  const mode = process.env.ODOO_API_MODE === "json2" ? "json2" : "jsonrpc";
  return { url: url!, db: db!, username: username!, apiKey: apiKey!, mode };
}

function log(level: "info" | "warn" | "error", msg: string, extra?: Record<string, unknown>) {
  const line = `[odoo] ${msg}`;
  if (level === "error") console.error(line, extra ?? "");
  else if (level === "warn") console.warn(line, extra ?? "");
  else if (process.env.ODOO_DEBUG === "1") console.info(line, extra ?? "");
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function withRetry<T>(label: string, fn: () => Promise<T>): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const retryable = !(err instanceof OdooError) || err.retryable;
      log(retryable && attempt < MAX_ATTEMPTS ? "warn" : "error", `${label} — tentative ${attempt}/${MAX_ATTEMPTS} échouée`, {
        error: err instanceof Error ? err.message : String(err),
      });
      if (!retryable || attempt === MAX_ATTEMPTS) break;
      await sleep(400 * 2 ** (attempt - 1));
    }
  }
  throw lastError;
}

async function postJson(url: string, body: unknown, headers: Record<string, string> = {}): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (err) {
    throw new OdooError(`Odoo injoignable : ${err instanceof Error ? err.message : String(err)}`, true);
  }
  const text = await res.text();
  let json: unknown;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    throw new OdooError(`Réponse Odoo non JSON (HTTP ${res.status})`, res.status >= 500 || res.status === 429);
  }
  if (!res.ok) {
    const msg = (json as { message?: string } | null)?.message ?? `HTTP ${res.status}`;
    throw new OdooError(`Erreur Odoo : ${msg}`, res.status >= 500 || res.status === 429, json);
  }
  return json;
}

type JsonRpcResponse = {
  result?: unknown;
  error?: { message: string; data?: { name?: string; message?: string; debug?: string } };
};

class OdooClient {
  private uid: number | null = null;
  private fieldsCache = new Map<string, Record<string, { type: string; string: string }>>();
  private versionCache: { serverVersion: string; major: number } | null = null;

  private get config() {
    return readConfig();
  }

  // ---------- Transport JSON-RPC ----------

  private async jsonRpc(service: string, method: string, args: unknown[]): Promise<unknown> {
    const { url } = this.config;
    const payload = { jsonrpc: "2.0", method: "call", params: { service, method, args }, id: Date.now() };
    const json = (await postJson(`${url}/jsonrpc`, payload)) as JsonRpcResponse;
    if (json.error) {
      const detail = json.error.data?.message ?? json.error.message;
      // Les erreurs serveur Odoo (AccessError, ValidationError, UserError...) sont métier → non rejouables.
      throw new OdooError(`Odoo : ${detail}`, false, json.error.data);
    }
    return json.result;
  }

  /** Authentifie le bot et met l'uid en cache (durée de vie de l'instance serverless). */
  async authenticate(): Promise<number> {
    if (this.uid) return this.uid;
    const { db, username, apiKey, mode } = this.config;
    if (mode === "json2") {
      // JSON-2 n'a pas d'étape de login : on lit l'utilisateur courant pour valider la clé.
      const me = (await this.json2("res.users", "context_get", {})) as { uid?: number };
      this.uid = me.uid ?? -1;
      return this.uid;
    }
    const uid = await withRetry("authenticate", () => this.jsonRpc("common", "authenticate", [db, username, apiKey, {}]));
    if (typeof uid !== "number" || uid <= 0) {
      throw new OdooError("Authentification Odoo refusée : vérifier ODOO_DB, ODOO_USERNAME et ODOO_API_KEY", false);
    }
    this.uid = uid;
    log("info", `authentifié uid=${uid}`);
    return uid;
  }

  // ---------- Transport JSON-2 ----------

  private async json2(model: string, method: string, body: Record<string, unknown>): Promise<unknown> {
    const { url, db, apiKey } = this.config;
    return postJson(`${url}/json/2/${model}/${method}`, body, {
      Authorization: `bearer ${apiKey}`,
      "X-Odoo-Database": db,
    });
  }

  // ---------- API ORM générique ----------

  /**
   * Appel ORM générique (forme execute_kw). En mode json2, `args` positionnels ne sont pas
   * supportés : utiliser les helpers ci-dessous (searchRead, create, write, callMethod).
   */
  async execute<T = unknown>(model: string, method: string, args: unknown[] = [], kwargs: Record<string, unknown> = {}): Promise<T> {
    const { db, apiKey, mode } = this.config;
    if (mode === "json2") {
      throw new OdooError("execute() positionnel indisponible en mode json2 : utiliser les helpers nommés", false);
    }
    const uid = await this.authenticate();
    return withRetry(`${model}.${method}`, () =>
      this.jsonRpc("object", "execute_kw", [db, uid, apiKey, model, method, args, kwargs]),
    ) as Promise<T>;
  }

  async searchRead<T = Record<string, unknown>>(
    model: string,
    domain: OdooDomain,
    fields: string[],
    opts: { limit?: number; order?: string; context?: Record<string, unknown> } = {},
  ): Promise<T[]> {
    if (this.config.mode === "json2") {
      return withRetry(`${model}.search_read`, () =>
        this.json2(model, "search_read", { domain, fields, ...opts }),
      ) as Promise<T[]>;
    }
    return this.execute<T[]>(model, "search_read", [domain], { fields, ...opts });
  }

  /** Crée un enregistrement. ATTENTION : create n'est jamais rejoué si Odoo a répondu (anti-doublon). */
  async create(model: string, values: Record<string, unknown>, context?: Record<string, unknown>): Promise<number> {
    if (this.config.mode === "json2") {
      const ids = (await withRetry(`${model}.create`, () =>
        this.json2(model, "create", { vals_list: [values], ...(context ? { context } : {}) }),
      )) as number[];
      return ids[0];
    }
    const res = await this.execute<number | number[]>(model, "create", [values], context ? { context } : {});
    return Array.isArray(res) ? res[0] : res;
  }

  async write(model: string, ids: number[], values: Record<string, unknown>): Promise<boolean> {
    if (this.config.mode === "json2") {
      return withRetry(`${model}.write`, () => this.json2(model, "write", { ids, vals: values })) as Promise<boolean>;
    }
    return this.execute<boolean>(model, "write", [ids, values]);
  }

  async unlink(model: string, ids: number[]): Promise<boolean> {
    if (this.config.mode === "json2") {
      return withRetry(`${model}.unlink`, () => this.json2(model, "unlink", { ids })) as Promise<boolean>;
    }
    return this.execute<boolean>(model, "unlink", [ids]);
  }

  /** Appelle une méthode métier sur des enregistrements (ex. action_confirm, button_validate). */
  async callMethod<T = unknown>(model: string, method: string, ids: number[], kwargs: Record<string, unknown> = {}): Promise<T> {
    if (this.config.mode === "json2") {
      return withRetry(`${model}.${method}`, () => this.json2(model, method, { ids, ...kwargs })) as Promise<T>;
    }
    return this.execute<T>(model, method, [ids], kwargs);
  }

  /** Liste des champs d'un modèle (mis en cache) — sert à s'adapter à la version d'Odoo. */
  async fields(model: string): Promise<Record<string, { type: string; string: string }>> {
    const cached = this.fieldsCache.get(model);
    if (cached) return cached;
    const res =
      this.config.mode === "json2"
        ? ((await withRetry(`${model}.fields_get`, () =>
            this.json2(model, "fields_get", { attributes: ["type", "string"] }),
          )) as Record<string, { type: string; string: string }>)
        : await this.execute<Record<string, { type: string; string: string }>>(model, "fields_get", [], {
            attributes: ["type", "string"],
          });
    this.fieldsCache.set(model, res);
    return res;
  }

  async hasField(model: string, field: string): Promise<boolean> {
    return field in (await this.fields(model));
  }

  /** Version du serveur Odoo (ex. "saas~18.3"). */
  async version(): Promise<{ serverVersion: string; major: number }> {
    if (this.versionCache) return this.versionCache;
    const { url } = this.config;
    const res = (await withRetry("version", async () => {
      if (this.config.mode === "json2") {
        return postJson(`${url}/web/version`, {});
      }
      return this.jsonRpc("common", "version", []);
    })) as { server_version?: string; server_version_info?: Array<number | string>; version?: string; version_info?: Array<number | string> };
    const serverVersion = res.server_version ?? res.version ?? "inconnue";
    const info = res.server_version_info ?? res.version_info ?? [];
    const rawMajor = String(info[0] ?? serverVersion);
    const major = Number.parseInt(rawMajor.replace(/^saas~/, ""), 10) || 0;
    this.versionCache = { serverVersion, major };
    return this.versionCache;
  }

  /**
   * Test de connexion complet (utilisé par /api/odoo/health).
   * Vérifie : accès à l'API externe (plan Custom requis sur Odoo Online), version 16 à 19,
   * authentification du bot, type d'opération « Réceptions » et droits nécessaires.
   */
  /**
   * Droit d'accès du bot sur un modèle. Odoo 18+ fournit `has_access` ; `check_access_rights`
   * (≤ 17) a été supprimé en Odoo 19. Renvoie undefined si aucune des deux n'est appelable :
   * la vérification est alors simplement ignorée (non bloquante).
   */
  private async hasAccess(model: string, op: "create" | "write" | "read" | "unlink"): Promise<boolean | undefined> {
    const attempts: Array<[string, unknown[], Record<string, unknown>]> = [
      ["has_access", [op], {}],
      ["check_access_rights", [op], { raise_exception: false }],
    ];
    for (const [method, args, kwargs] of attempts) {
      try {
        return Boolean(await this.execute(model, method, args, kwargs));
      } catch (err) {
        log("warn", `${model}.${method} indisponible`, { error: err instanceof Error ? err.message : String(err) });
      }
    }
    return undefined;
  }

  async healthCheck(): Promise<{
    ok: boolean;
    mode: string;
    serverVersion?: string;
    versionSupported?: boolean;
    uid?: number;
    receiptsPickingTypes?: Array<{ id: number; name: string; warehouse: string }>;
    rights?: Record<string, boolean>;
    warnings: string[];
    error?: string;
    hint?: string;
  }> {
    // Mode lu sans lever d'erreur : une configuration incomplète doit s'afficher dans le bandeau,
    // pas faire planter la route (readConfig() lève une OdooError si une variable manque).
    const mode = process.env.ODOO_API_MODE === "json2" ? "json2" : "jsonrpc";
    const warnings: string[] = [];
    let serverVersion: string | undefined;
    let versionSupported: boolean | undefined;
    try {
      void this.config; // vérifie la présence des 4 variables Odoo
      const v = await this.version();
      serverVersion = v.serverVersion;
      versionSupported = v.major >= SUPPORTED_ODOO.min && v.major <= SUPPORTED_ODOO.max;
      if (!versionSupported) {
        warnings.push(
          `Version Odoo ${v.serverVersion} hors de la plage testée (${SUPPORTED_ODOO.min} à ${SUPPORTED_ODOO.max}).` +
            (v.major > SUPPORTED_ODOO.max ? " Envisager ODOO_API_MODE=json2." : ""),
        );
      }
      const uid = await this.authenticate();
      const types = await this.searchRead<{ id: number; name: string; warehouse_id: OdooMany2one }>(
        "stock.picking.type",
        [["code", "=", "incoming"]],
        ["id", "name", "warehouse_id"],
      );
      if (!types.length) warnings.push("Aucun type d'opération « Réceptions » (code incoming) visible par le bot.");
      const rights: Record<string, boolean> = {};
      if (mode === "jsonrpc") {
        for (const [model, op] of [["stock.picking", "create"], ["stock.quant", "write"], ["product.product", "create"]] as const) {
          const allowed = await this.hasAccess(model, op);
          if (allowed !== undefined) rights[`${model}.${op}`] = allowed;
        }
        for (const [k, allowed] of Object.entries(rights)) if (!allowed) warnings.push(`Droit manquant pour le bot : ${k} (rôle Inventaire : Administrateur requis).`);
      }
      return {
        ok: true,
        mode,
        serverVersion,
        versionSupported,
        uid,
        rights,
        warnings,
        receiptsPickingTypes: types.map((t) => ({ id: t.id, name: t.name, warehouse: t.warehouse_id ? t.warehouse_id[1] : "—" })),
      };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      return { ok: false, mode, serverVersion, versionSupported, warnings, error, hint: explainOdooError(error, !!serverVersion) };
    }
  }
}

/** Plage de versions ciblée par le MVP (JSON-RPC classique). */
// Odoo 19 (dont les versions SaaS « saas~19.x » d'Odoo Online) : JSON-RPC encore disponible mais déprécié.
export const SUPPORTED_ODOO = { min: 16, max: 19 } as const;

/**
 * Traduit une erreur de connexion en piste de résolution.
 * Sur Odoo Online, l'API externe n'est ouverte qu'avec le plan Custom : sans lui, le serveur répond
 * (la version est lisible) mais l'authentification ou les appels ORM sont refusés.
 */
export function explainOdooError(message: string, serverReachable: boolean): string {
  const m = message.toLowerCase();
  if (m.includes("configuration odoo incomplète")) {
    return "Ajouter la ou les variables indiquées dans Vercel (Settings → Environment Variables, cocher Production), puis Redeploy.";
  }
  if (m.includes("non json")) {
    return "L'adresse ne répond pas comme un serveur Odoo : ODOO_URL doit être exactement https://magicparc.odoo.com (sans /odoo ni /web à la fin).";
  }
  if (!serverReachable || m.includes("injoignable")) {
    return "Serveur Odoo injoignable : vérifier ODOO_URL (ex. https://magicparc.odoo.com).";
  }
  if (/(plan|subscription|abonnement|custom|external api|api externe|not allowed|forbidden|http 403)/.test(m)) {
    return "L'API externe semble désactivée sur cette base : sur Odoo Online, elle nécessite le plan Custom.";
  }
  if (m.includes("authentification") || m.includes("access denied") || m.includes("accessdenied")) {
    return "Authentification refusée. Vérifier ODOO_DB, ODOO_USERNAME (identifiant du bot) et ODOO_API_KEY (générée depuis le compte du bot). " +
      "Si tout est correct, vérifier que l'abonnement est bien le plan Custom (requis pour l'API externe sur Odoo Online).";
  }
  if (m.includes("method") && m.includes("does not exist")) {
    return "Méthode Odoo absente de cette version d'Odoo : signaler ce message pour adaptation de l'application.";
  }
  if (m.includes("database") || m.includes("base de données")) {
    return "Base de données introuvable : vérifier ODOO_DB.";
  }
  return "Voir le message d'erreur Odoo ci-dessus.";
}

/** Singleton serveur. */
export const odoo = new OdooClient();

/** Utilitaire : extrait l'id d'un many2one Odoo. */
export function m2oId(value: OdooMany2one | undefined): number | undefined {
  return Array.isArray(value) ? value[0] : undefined;
}
export function m2oName(value: OdooMany2one | undefined): string | undefined {
  return Array.isArray(value) ? value[1] : undefined;
}
