import { Electroview } from "electrobun/view";
import type { AiStreamEvent } from "../../shared/aiTypes";
import type { DebugSessionState } from "../../shared/ideTypes";
import type { LicenseSnapshot } from "../../shared/licenseTypes";
import type { LongwangRPCSchema, LspDiagnostic } from "../../shared/rpcSchema";
import type {
	ExtensionLogEntry,
	ExtensionResolutionSummary,
	LongwangExtensionRecord,
} from "../../shared/extensionTypes";
import type { GhRunWatchEvent } from "../../shared/studioTypes";
import type { UpdateCheckResult } from "../../shared/updaterTypes";

type PtyOutputListener = (payload: { ptyId: number; data: string }) => void;
type PtyExitListener = (payload: { ptyId: number }) => void;
type DiagnosticsListener = (payload: {
	filePath: string;
	diagnostics: LspDiagnostic[];
}) => void;
type UpdateListener = (payload: UpdateCheckResult) => void;
type DebugListener = (payload: DebugSessionState) => void;
type AiStreamListener = (payload: AiStreamEvent) => void;
type ExternalFileListener = (payload: { filePath: string; content: string }) => void;
type GhRunWatchListener = (payload: GhRunWatchEvent) => void;
type LicenseUpdatedListener = (payload: {
	snapshot: LicenseSnapshot;
	extensionsPayload: {
		extensions: LongwangExtensionRecord[];
		logs: ExtensionLogEntry[];
		userExtDir: string;
		resolution: ExtensionResolutionSummary;
	};
}) => void;

const ptyOutputListeners = new Set<PtyOutputListener>();
const ptyExitListeners = new Set<PtyExitListener>();
const diagnosticsListeners = new Set<DiagnosticsListener>();
const updateListeners = new Set<UpdateListener>();
const debugListeners = new Set<DebugListener>();
const aiStreamListeners = new Set<AiStreamListener>();
const externalFileListeners = new Set<ExternalFileListener>();
const ghRunWatchListeners = new Set<GhRunWatchListener>();
const licenseUpdatedListeners = new Set<LicenseUpdatedListener>();

const rpc = Electroview.defineRPC<LongwangRPCSchema>({
	maxRequestTime: 180000,
	handlers: {
		messages: {
			ptyOutput: (payload) => {
				for (const fn of ptyOutputListeners) fn(payload);
			},
			ptyExit: (payload) => {
				for (const fn of ptyExitListeners) fn(payload);
			},
			lspDiagnostics: (payload) => {
				for (const fn of diagnosticsListeners) fn(payload);
			},
			updateAvailable: (payload) => {
				for (const fn of updateListeners) fn(payload);
			},
			dbgState: (payload) => {
				for (const fn of debugListeners) fn(payload);
			},
			aiStream: (payload) => {
				for (const fn of aiStreamListeners) fn(payload);
			},
			externalFileUpdated: (payload) => {
				for (const fn of externalFileListeners) fn(payload);
			},
			ghRunWatch: (payload) => {
				for (const fn of ghRunWatchListeners) fn(payload);
			},
			licenseUpdated: (payload) => {
				for (const fn of licenseUpdatedListeners) fn(payload);
			},
		},
	},
});

export const electroview = new Electroview({ rpc });
export const hostRpc = rpc.requestProxy;

export function onPtyOutput(fn: PtyOutputListener): () => void {
	ptyOutputListeners.add(fn);
	return () => ptyOutputListeners.delete(fn);
}

export function onPtyExit(fn: PtyExitListener): () => void {
	ptyExitListeners.add(fn);
	return () => ptyExitListeners.delete(fn);
}

export function onLspDiagnostics(fn: DiagnosticsListener): () => void {
	diagnosticsListeners.add(fn);
	return () => diagnosticsListeners.delete(fn);
}

export function onUpdateAvailable(fn: UpdateListener): () => void {
	updateListeners.add(fn);
	return () => updateListeners.delete(fn);
}

export function onDbgState(fn: DebugListener): () => void {
	debugListeners.add(fn);
	return () => debugListeners.delete(fn);
}

export function onAiStream(fn: AiStreamListener): () => void {
	aiStreamListeners.add(fn);
	return () => aiStreamListeners.delete(fn);
}

export function onExternalFileUpdated(fn: ExternalFileListener): () => void {
	externalFileListeners.add(fn);
	return () => externalFileListeners.delete(fn);
}

export function onGhRunWatch(fn: GhRunWatchListener): () => void {
	ghRunWatchListeners.add(fn);
	return () => ghRunWatchListeners.delete(fn);
}

export function onLicenseUpdated(fn: LicenseUpdatedListener): () => void {
	licenseUpdatedListeners.add(fn);
	return () => licenseUpdatedListeners.delete(fn);
}
