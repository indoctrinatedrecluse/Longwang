import { LoroDoc, UndoManager } from "loro-crdt/base64";

export interface LoroFileState {
	doc: LoroDoc;
	undoManager: UndoManager;
	opCount: number;
}

function uint8ToBase64(bytes: Uint8Array): string {
	let bin = "";
	const chunk = 0x8000;
	for (let i = 0; i < bytes.length; i += chunk) {
		bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
	}
	return btoa(bin);
}

function base64ToUint8(base64: string): Uint8Array {
	const bin = atob(base64);
	const out = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) {
		out[i] = bin.charCodeAt(i);
	}
	return out;
}

export class LoroBufferManager {
	private docs = new Map<string, LoroFileState>();

	initDocument(filePath: string, initialText: string): LoroFileState {
		const doc = new LoroDoc();
		const text = doc.getText("content");
		if (initialText.length > 0) {
			text.insert(0, initialText);
			doc.commit();
		}
		const undoManager = new UndoManager(doc, { maxUndoSteps: 200 });
		const state: LoroFileState = { doc, undoManager, opCount: 1 };
		this.docs.set(filePath, state);
		return state;
	}

	getOrInit(filePath: string, fallbackText = ""): LoroFileState {
		return this.docs.get(filePath) ?? this.initDocument(filePath, fallbackText);
	}

	applyChange(
		filePath: string,
		fromOffset: number,
		deleteCount: number,
		insertText: string,
	): LoroFileState {
		const state = this.getOrInit(filePath);
		const text = state.doc.getText("content");
		if (deleteCount > 0) {
			text.delete(fromOffset, deleteCount);
		}
		if (insertText.length > 0) {
			text.insert(fromOffset, insertText);
		}
		state.doc.commit();
		state.opCount += 1;
		return state;
	}

	exportSnapshotBase64(filePath: string): string {
		const state = this.docs.get(filePath);
		if (!state) return "";
		const bytes = state.doc.export({ mode: "snapshot" });
		return uint8ToBase64(bytes);
	}

	restoreFromSnapshotBase64(
		filePath: string,
		snapshotBase64: string,
	): { text: string; state: LoroFileState } {
		const bytes = base64ToUint8(snapshotBase64);
		const doc = LoroDoc.fromSnapshot(bytes);
		const undoManager = new UndoManager(doc, { maxUndoSteps: 200 });
		const state: LoroFileState = {
			doc,
			undoManager,
			opCount: (this.docs.get(filePath)?.opCount ?? 0) + 1,
		};
		this.docs.set(filePath, state);
		return { text: doc.getText("content").toString(), state };
	}

	getMeta(filePath: string): {
		opCount: number;
		frontiersCount: number;
		peerId: string;
	} {
		const state = this.docs.get(filePath);
		if (!state) {
			return { opCount: 0, frontiersCount: 0, peerId: "-" };
		}
		return {
			opCount: state.opCount,
			frontiersCount: state.doc.frontiers().length,
			peerId: String(state.doc.peerIdStr).slice(0, 10),
		};
	}

	remove(filePath: string): void {
		this.docs.delete(filePath);
	}
}
