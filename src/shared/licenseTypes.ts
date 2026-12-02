export type LicenseMode = "trial" | "user" | "dev" | "admin";

export type LicenseStatusCode =
	| "trial-active"
	| "trial-expired"
	| "active"
	| "offline-grace"
	| "revoked"
	| "suspended"
	| "expired"
	| "hwid-mismatch";

export interface LicenseSnapshot {
	mode: LicenseMode;
	isPaid: boolean;
	status: LicenseStatusCode;
	statusMessage: string;
	badgeLabel: string;
	username: string;
	maskedKey: string | null;
	hasKey: boolean;
	productId: string;
	serverUrl: string;
	hwid: string;
	machineName: string;
	platform: string;
	activatedAt: string | null;
	lastValidatedAt: string | null;
	expiresAt: string | null;
	trialStartedAt: string;
	trialEndsAt: string;
	trialDaysTotal: number;
	trialDaysUsed: number;
	trialDaysRemaining: number;
	offlineGraceDaysRemaining: number | null;
	licenseText: string;
}

export interface ActivateLicenseInput {
	licenseKey: string;
	username?: string;
	password?: string;
	productId?: string;
	serverUrl?: string;
}

export interface LicenseActionResult {
	ok: boolean;
	error?: string;
	message: string;
	snapshot: LicenseSnapshot;
}

export interface RevealLicenseKeyResult {
	ok: boolean;
	licenseKey: string | null;
	error?: string;
}
