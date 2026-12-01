import { Electroview } from "electrobun/view";
import type { AiStreamEvent } from "../../shared/aiTypes";
import type { DebugSessionState } from "../../shared/ideTypes";
import type { LongwangRPCSchema, LspDiagnostic } from "../../shared/rpcSchema";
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

const ptyOutputListeners = new Set<PtyOutputListener>();
const ptyExitListeners = new Set<PtyExitListener>();
const diagnosticsListeners = new Set<DiagnosticsListener>();
const updateListeners = new Set<UpdateListener>();
const debugListeners = new Set<DebugListener>();
const aiStreamListeners = new Set<AiStreamListener>();
const externalFileListeners = new Set<ExternalFileListener>();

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
