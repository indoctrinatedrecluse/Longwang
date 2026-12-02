import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { hostname } from "node:os";
import { dirname, resolve } from "node:path";
import type {
	ActivateLicenseInput,
	LicenseActionResult,
	LicenseMode,
	LicenseSnapshot,
	RevealLicenseKeyResult,
} from "../shared/licenseTypes";
import {
	dpapiProtect,
	dpapiUnprotect,
	getMachineGuid,
	regDeleteValue,
	regGetString,
	regSetString,
} from "./nativeCore";
import { APP_VERSION } from "./updater";

export const DEFAULT_LICENSOR_URL = "https://licensor-h5zdysrkqa-uc.a.run.app";
export const DEFAULT_PRODUCT_ID = "longwang";
export const TRIAL_DURATION_DAYS = 60;
export const OFFLINE_GRACE_DAYS = 14;
export const LICENSE_REG_SUBKEY = "Software\\Longwang\\License";

const REG_VAL_TRIAL = "TrialStateEnc";
const REG_VAL_PAID = "PaidStateEnc";

interface StoredTrialState {
	startedAt: string;
	trialDays: number;
	hwid: string;
}

interface StoredPaidState {
	licenseKey: string;
	prefix: "USER" | "DEV" | "ADM";
	mode: Exclude<LicenseMode, "trial">;
	username: string;
	productId: string;
	serverUrl: string;
	hwid: string;
	activatedAt: string;
	lastValidatedAt: string;
	expiresAt: string | null;
}

export type FetchLike = (
	input: string | URL | Request,
	init?: RequestInit,
) => Promise<Response>;

const FALLBACK_LICENSE_TEXT = `LONGWANG PROPRIETARY SOFTWARE LICENSE AGREEMENT

Copyright (c) 2026 Abhishek Mitra (indoctrinatedrecluse). All Rights Reserved.

Without prior express written permission from Abhishek Mitra (abmitra1999@gmail.com),
you may NOT copy, modify, redistribute, sublicense, publish, reverse engineer, or sell
Longwang or any derivative works thereof.

For licensing or written permission inquiries: abmitra1999@gmail.com`;

export function readRepositoryLicenseText(): string {
	const candidates = [
		resolve(process.cwd(), "LICENSE"),
		resolve(import.meta.dir, "../../LICENSE"),
		resolve(dirname(process.execPath), "../Resources/app/LICENSE"),
	];
	for (const p of candidates) {
		try {
			if (existsSync(p)) {
				const txt = readFileSync(p, "utf8").trim();
				if (txt.length > 40) return txt;
			}
		} catch {
			// Ignore and try next path
		}
	}
	return FALLBACK_LICENSE_TEXT;
}

export function detectLicenseModeFromKey(key: string): {
	prefix: "USER" | "DEV" | "ADM" | null;
	mode: Exclude<LicenseMode, "trial"> | null;
} {
	const upper = key.trim().toUpperCase();
	if (/^ADM-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(upper) || upper.startsWith("ADM-")) {
		return { prefix: "ADM", mode: "admin" };
	}
	if (/^DEV-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(upper) || upper.startsWith("DEV-")) {
		return { prefix: "DEV", mode: "dev" };
	}
	if (/^USER-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(upper) || upper.startsWith("USER-")) {
		return { prefix: "USER", mode: "user" };
	}
	return { prefix: null, mode: null };
}

export function maskLicenseKey(key: string): string {
	const trimmed = key.trim();
	const parts = trimmed.split("-");
	if (parts.length >= 4) {
		return `${parts[0]}-••••-••••-${parts[parts.length - 1]}`;
	}
	if (trimmed.length <= 6) return "••••";
	return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export function computeMachineHwid(): string {
	const machineGuid = getMachineGuid().trim();
	const raw = [
		machineGuid || "noguid",
		hostname(),
		process.platform,
		process.arch,
	].join("|");
	const digest = createHash("sha256").update(raw, "utf8").digest("hex").toUpperCase();
	return `LW-${digest.slice(0, 20)}`;
}

function getPlatformSlug(): string {
	const osName = process.platform === "win32" ? "windows" : process.platform;
	const arch = process.arch === "x64" ? "amd64" : process.arch;
	return `${osName}-${arch}`;
}

export class LicenseManager {
	private readonly regSubkey: string;
	private readonly fetchFn: FetchLike;
	private readonly nowFn: () => Date;
	private readonly hwid: string;
	private readonly cachedLicenseText: string;

	constructor(options?: {
		regSubkey?: string;
		fetchFn?: FetchLike;
		nowFn?: () => Date;
		hwidOverride?: string;
	}) {
		this.regSubkey = options?.regSubkey ?? LICENSE_REG_SUBKEY;
		this.fetchFn = options?.fetchFn ?? ((input, init) => fetch(input, init));
		this.nowFn = options?.nowFn ?? (() => new Date());
		this.hwid = options?.hwidOverride ?? computeMachineHwid();
		this.cachedLicenseText = readRepositoryLicenseText();
		// Always ensure at least a 60-day Trial license entry exists in Registry
		this.ensureTrialState();
	}

	getHwid(): string {
		return this.hwid;
	}

	private readEncryptedJson<T>(valueName: string): T | null {
		try {
			const cipher = regGetString(this.regSubkey, valueName);
			if (!cipher) return null;
			const plain = dpapiUnprotect(cipher);
			if (!plain) return null;
			return JSON.parse(plain) as T;
		} catch {
			return null;
		}
	}

	private writeEncryptedJson(valueName: string, data: unknown): void {
		const raw = JSON.stringify(data);
		const cipher = dpapiProtect(raw);
		if (!cipher) {
			throw new Error("DPAPI encryption failed while persisting license state.");
		}
		const ok = regSetString(this.regSubkey, valueName, cipher);
		if (!ok) {
			throw new Error(`Failed to write Win32 Registry value ${valueName}.`);
		}
	}

	private ensureTrialState(): StoredTrialState {
		const existing = this.readEncryptedJson<StoredTrialState>(REG_VAL_TRIAL);
		if (
			existing &&
			typeof existing.startedAt === "string" &&
			!Number.isNaN(Date.parse(existing.startedAt))
		) {
			return {
				startedAt: existing.startedAt,
				trialDays: existing.trialDays || TRIAL_DURATION_DAYS,
				hwid: existing.hwid || this.hwid,
			};
		}

		const fresh: StoredTrialState = {
			startedAt: this.nowFn().toISOString(),
			trialDays: TRIAL_DURATION_DAYS,
			hwid: this.hwid,
		};
		this.writeEncryptedJson(REG_VAL_TRIAL, fresh);
		return fresh;
	}

	private readPaidState(): StoredPaidState | null {
		const paid = this.readEncryptedJson<StoredPaidState>(REG_VAL_PAID);
		if (!paid || !paid.licenseKey) return null;
		// Check if paid key expires_at has passed locally
		if (paid.expiresAt) {
			const expMs = Date.parse(paid.expiresAt);
			if (!Number.isNaN(expMs) && this.nowFn().getTime() > expMs) {
				return paid;
			}
		}
		return paid;
	}

	getSnapshot(): LicenseSnapshot {
		const now = this.nowFn();
		const trial = this.ensureTrialState();
		const trialStartMs = Date.parse(trial.startedAt);
		const trialDaysTotal = trial.trialDays || TRIAL_DURATION_DAYS;
		const trialEndMs = trialStartMs + trialDaysTotal * 86_400_000;
		const trialDaysUsed = Math.max(
			0,
			Math.floor((now.getTime() - trialStartMs) / 86_400_000),
		);
		const trialDaysRemaining = Math.max(
			0,
			Math.ceil((trialEndMs - now.getTime()) / 86_400_000),
		);

		const paid = this.readPaidState();
		if (paid) {
			const expMs = paid.expiresAt ? Date.parse(paid.expiresAt) : NaN;
			const isExpired =
				paid.expiresAt !== null && !Number.isNaN(expMs) && now.getTime() > expMs;
			const lastValMs = Date.parse(paid.lastValidatedAt || paid.activatedAt);
			const daysSinceHeartbeat = Number.isNaN(lastValMs)
				? 0
				: Math.floor((now.getTime() - lastValMs) / 86_400_000);
			const graceLeft = Math.max(0, OFFLINE_GRACE_DAYS - daysSinceHeartbeat);

			const badgeLabelMap: Record<Exclude<LicenseMode, "trial">, string> = {
				user: "USER EDITION",
				dev: "DEV FORGE",
				admin: "龍王 ADMIN",
			};

			if (isExpired) {
				return {
					mode: "trial",
					isPaid: false,
					status: "expired",
					statusMessage: "Paid license has expired; reverted to Trial state.",
					badgeLabel: badgeLabelMap[paid.mode],
					username: paid.username,
					maskedKey: maskLicenseKey(paid.licenseKey),
					hasKey: true,
					productId: paid.productId,
					serverUrl: paid.serverUrl,
					hwid: this.hwid,
					machineName: hostname(),
					platform: getPlatformSlug(),
					activatedAt: paid.activatedAt,
					lastValidatedAt: paid.lastValidatedAt,
					expiresAt: paid.expiresAt,
					trialStartedAt: trial.startedAt,
					trialEndsAt: new Date(trialEndMs).toISOString(),
					trialDaysTotal,
					trialDaysUsed,
					trialDaysRemaining,
					offlineGraceDaysRemaining: 0,
					licenseText: this.cachedLicenseText,
				};
			}

			return {
				mode: paid.mode,
				isPaid: true,
				status: daysSinceHeartbeat > 3 ? "offline-grace" : "active",
				statusMessage:
					daysSinceHeartbeat > 3
						? `Active offline (${graceLeft}d heartbeat grace left)`
						: `Activated for ${paid.username}`,
				badgeLabel: badgeLabelMap[paid.mode],
				username: paid.username,
				maskedKey: maskLicenseKey(paid.licenseKey),
				hasKey: true,
				productId: paid.productId,
				serverUrl: paid.serverUrl,
				hwid: this.hwid,
				machineName: hostname(),
				platform: getPlatformSlug(),
				activatedAt: paid.activatedAt,
				lastValidatedAt: paid.lastValidatedAt,
				expiresAt: paid.expiresAt,
				trialStartedAt: trial.startedAt,
				trialEndsAt: new Date(trialEndMs).toISOString(),
				trialDaysTotal,
				trialDaysUsed,
				trialDaysRemaining,
				offlineGraceDaysRemaining: graceLeft,
				licenseText: this.cachedLicenseText,
			};
		}

		const trialExpired = trialDaysRemaining <= 0;
		return {
			mode: "trial",
			isPaid: false,
			status: trialExpired ? "trial-expired" : "trial-active",
			statusMessage: trialExpired
				? "60-day evaluation trial expired — activate a paid license to unlock UI studios."
				: `60-day evaluation trial active (${trialDaysRemaining} days remaining)`,
			badgeLabel: trialExpired ? "TRIAL EXPIRED" : `TRIAL · ${trialDaysRemaining}D`,
			username: "Trial User",
			maskedKey: null,
			hasKey: false,
			productId: DEFAULT_PRODUCT_ID,
			serverUrl: DEFAULT_LICENSOR_URL,
			hwid: this.hwid,
			machineName: hostname(),
			platform: getPlatformSlug(),
			activatedAt: null,
			lastValidatedAt: null,
			expiresAt: null,
			trialStartedAt: trial.startedAt,
			trialEndsAt: new Date(trialEndMs).toISOString(),
			trialDaysTotal,
			trialDaysUsed,
			trialDaysRemaining,
			offlineGraceDaysRemaining: null,
			licenseText: this.cachedLicenseText,
		};
	}

	revealLicenseKey(): RevealLicenseKeyResult {
		const paid = this.readPaidState();
		if (!paid?.licenseKey) {
			return {
				ok: false,
				licenseKey: null,
				error: "No encrypted paid license key stored in Registry.",
			};
		}
		return {
			ok: true,
			licenseKey: paid.licenseKey,
		};
	}

	async activateLicense(input: ActivateLicenseInput): Promise<LicenseActionResult> {
		const licenseKey = input.licenseKey.trim().toUpperCase();
		const usernameInput = (input.username ?? "").trim();
		const password = input.password ?? "";
		const productId = (input.productId ?? DEFAULT_PRODUCT_ID).trim() || DEFAULT_PRODUCT_ID;
		const serverUrl = (input.serverUrl ?? DEFAULT_LICENSOR_URL).trim().replace(/\/+$/, "");

		if (!licenseKey) {
			return {
				ok: false,
				error: "License key is required.",
				message: "License key is required.",
				snapshot: this.getSnapshot(),
			};
		}

		const detected = detectLicenseModeFromKey(licenseKey);
		if (!detected.prefix || !detected.mode) {
			return {
				ok: false,
				error: "Invalid license key prefix. Expected ADM-..., DEV-..., or USER-....",
				message: "Invalid license key format.",
				snapshot: this.getSnapshot(),
			};
		}

		if (detected.prefix !== "ADM") {
			if (!usernameInput) {
				return {
					ok: false,
					error: `${detected.prefix} licenses require the assigned username.`,
					message: "Username required.",
					snapshot: this.getSnapshot(),
				};
			}
			if (!password) {
				return {
					ok: false,
					error: `${detected.prefix} licenses require account password verification.`,
					message: "Password required.",
					snapshot: this.getSnapshot(),
				};
			}
		}

		try {
			const activateRes = await this.fetchFn(
				`${serverUrl}/api/v1/license/activate`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						license_key: licenseKey,
						product_id: productId,
						username: usernameInput,
						password: detected.prefix === "ADM" ? "" : password,
						hwid: this.hwid,
						machine_name: hostname(),
						platform: getPlatformSlug(),
						app_version: APP_VERSION,
					}),
				},
			);

			const activateJson = (await activateRes.json().catch(() => ({}))) as {
				success?: boolean;
				status?: string;
				message?: string;
				error?: string;
				expires_at?: string | null;
			};

			if (!activateRes.ok || !activateJson.success) {
				const errMsg =
					activateJson.error ||
					activateJson.message ||
					`Activation rejected (${activateRes.status})`;
				return {
					ok: false,
					error: errMsg,
					message: errMsg,
					snapshot: this.getSnapshot(),
				};
			}

			// Immediately validate to retrieve authoritative username assignment & HWID binding confirmation
			const valRes = await this.fetchFn(`${serverUrl}/api/v1/license/validate`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					license_key: licenseKey,
					product_id: productId,
					hwid: this.hwid,
					username: detected.prefix === "ADM" ? "" : usernameInput,
				}),
			});

			const valJson = (await valRes.json().catch(() => ({}))) as {
				valid?: boolean;
				status?: string;
				username?: string;
				expires_at?: string | null;
				message?: string;
			};

			if (!valRes.ok || !valJson.valid) {
				const msg = valJson.message || `Validation check failed (${valJson.status ?? valRes.status})`;
				return {
					ok: false,
					error: msg,
					message: msg,
					snapshot: this.getSnapshot(),
				};
			}

			const assignedUsername = (valJson.username ?? "").trim() || usernameInput;
			if (detected.prefix === "ADM" && !assignedUsername) {
				// Admin license must still be assigned to a username even though password isn't verified
				return {
					ok: false,
					error: "Admin license must be assigned to a username in Licensor before use.",
					message: "Admin license lacks an assigned username.",
					snapshot: this.getSnapshot(),
				};
			}

			const nowIso = this.nowFn().toISOString();
			const record: StoredPaidState = {
				licenseKey,
				prefix: detected.prefix,
				mode: detected.mode,
				username: assignedUsername,
				productId,
				serverUrl,
				hwid: this.hwid,
				activatedAt: nowIso,
				lastValidatedAt: nowIso,
				expiresAt: valJson.expires_at ?? activateJson.expires_at ?? null,
			};
			this.writeEncryptedJson(REG_VAL_PAID, record);

			const snapshot = this.getSnapshot();
			return {
				ok: true,
				message: `Activated ${detected.prefix} license for ${assignedUsername}.`,
				snapshot,
			};
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			return {
				ok: false,
				error: `Unable to reach Licensor server: ${msg}`,
				message: `Network error: ${msg}`,
				snapshot: this.getSnapshot(),
			};
		}
	}

	async validateStoredLicense(): Promise<LicenseActionResult> {
		const paid = this.readPaidState();
		if (!paid) {
			return {
				ok: true,
				message: "Running in 60-day evaluation Trial mode.",
				snapshot: this.getSnapshot(),
			};
		}

		try {
			const res = await this.fetchFn(`${paid.serverUrl}/api/v1/license/validate`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					license_key: paid.licenseKey,
					product_id: paid.productId,
					hwid: this.hwid,
					username: paid.prefix === "ADM" ? "" : paid.username,
				}),
			});

			if (!res.ok) {
				const snap = this.getSnapshot();
				return {
					ok: false,
					error: `Server validation returned HTTP ${res.status}`,
					message: `Heartbeat unreachable (${res.status}); using cached offline grace.`,
					snapshot: snap,
				};
			}

			const data = (await res.json().catch(() => ({}))) as {
				valid?: boolean;
				status?: string;
				username?: string;
				expires_at?: string | null;
				message?: string;
			};

			if (!data.valid) {
				const reason = data.status ?? "invalid";
				// Authoritative server denial (revoked / suspended / not_found / hwid_unregistered / unassigned / expired)
				regDeleteValue(this.regSubkey, REG_VAL_PAID);
				return {
					ok: false,
					error: data.message || `License rejected by server (${reason}). Reverted to Trial.`,
					message: data.message || `Reverted to Trial (${reason}).`,
					snapshot: this.getSnapshot(),
				};
			}

			const updated: StoredPaidState = {
				...paid,
				username: (data.username ?? "").trim() || paid.username,
				expiresAt: data.expires_at ?? paid.expiresAt,
				lastValidatedAt: this.nowFn().toISOString(),
			};
			this.writeEncryptedJson(REG_VAL_PAID, updated);
			return {
				ok: true,
				message: `Verified active ${updated.prefix} license with Licensor.`,
				snapshot: this.getSnapshot(),
			};
		} catch (err) {
			// Offline network resilience: retain offline grace period
			const snap = this.getSnapshot();
			return {
				ok: true,
				message: `Offline heartbeat skipped (${err instanceof Error ? err.message : "offline"}).`,
				snapshot: snap,
			};
		}
	}

	async removeLicense(passwordForDeactivate = ""): Promise<LicenseActionResult> {
		const paid = this.readPaidState();
		if (paid) {
			// Best-effort remote seat release on Licensor
			try {
				await this.fetchFn(`${paid.serverUrl}/api/v1/license/deactivate`, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						license_key: paid.licenseKey,
						product_id: paid.productId,
						hwid: this.hwid,
						username: paid.prefix === "ADM" ? "" : paid.username,
						password: paid.prefix === "ADM" ? "" : passwordForDeactivate,
					}),
				});
			} catch {
				// Still remove locally so user isn't stuck offline
			}
			regDeleteValue(this.regSubkey, REG_VAL_PAID);
		}
		// Never delete TrialStateEnc so Trial continuity stays intact!
		const snap = this.getSnapshot();
		return {
			ok: true,
			message: `Paid license removed. Reverted to Trial mode (${snap.trialDaysRemaining}d remaining).`,
			snapshot: snap,
		};
	}
}
