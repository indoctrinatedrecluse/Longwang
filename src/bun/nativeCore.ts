import { CString, FFIType, dlopen, ptr, type Pointer } from "bun:ffi";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type {
	CppOutlineResult,
	PieceTableStats,
	SearchResult,
	WrenEvalResult,
} from "../shared/rpcSchema";

function resolveNativeLibraryPath(): string {
	const candidates = [
		resolve(import.meta.dir, "../bin/longwang_core.dll"),
		resolve(dirname(process.execPath), "../Resources/app/bin/longwang_core.dll"),
		resolve(process.cwd(), "native/build/longwang_core.dll"),
		resolve(dirname(process.execPath), "bin/longwang_core.dll"),
		resolve(dirname(process.execPath), "longwang_core.dll"),
		resolve(import.meta.dir, "../../native/build/longwang_core.dll"),
	];
	for (const candidate of candidates) {
		if (existsSync(candidate)) {
			return candidate;
		}
	}
	throw new Error(
		`Could not locate longwang_core.dll. Searched:\n${candidates.join("\n")}`,
	);
}

function toCString(str: string): { buf: Buffer; ptr: Pointer; byteLen: number } {
	const raw = Buffer.from(str, "utf8");
	const buf = Buffer.allocUnsafe(raw.length + 1);
	raw.copy(buf);
	buf[raw.length] = 0;
	return { buf, ptr: ptr(buf), byteLen: raw.length };
}

const dllPath = resolveNativeLibraryPath();

const lib = dlopen(dllPath, {
	lw_free_string: { args: [FFIType.ptr], returns: FFIType.void },
	lw_version: { args: [], returns: FFIType.ptr },

	lw_pt_create: {
		args: [FFIType.ptr, FFIType.u64],
		returns: FFIType.ptr,
	},
	lw_pt_create_from_file: { args: [FFIType.ptr], returns: FFIType.ptr },
	lw_pt_destroy: { args: [FFIType.ptr], returns: FFIType.void },
	lw_pt_insert: {
		args: [FFIType.ptr, FFIType.u64, FFIType.ptr, FFIType.u64],
		returns: FFIType.i32,
	},
	lw_pt_erase: {
		args: [FFIType.ptr, FFIType.u64, FFIType.u64],
		returns: FFIType.i32,
	},
	lw_pt_length: { args: [FFIType.ptr], returns: FFIType.u64 },
	lw_pt_line_count: { args: [FFIType.ptr], returns: FFIType.u64 },
	lw_pt_get_text: {
		args: [FFIType.ptr, FFIType.u64, FFIType.u64],
		returns: FFIType.ptr,
	},
	lw_pt_stats_json: { args: [FFIType.ptr], returns: FFIType.ptr },
	lw_pt_save_file: { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.i32 },

	lw_wren_eval: { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.ptr },

	lw_list_workspace_files: {
		args: [FFIType.ptr, FFIType.u64],
		returns: FFIType.ptr,
	},
	lw_search_workspace: {
		args: [FFIType.ptr, FFIType.ptr, FFIType.i32, FFIType.i32, FFIType.u64],
		returns: FFIType.ptr,
	},
	lw_cpp_outline: {
		args: [FFIType.ptr, FFIType.u64],
		returns: FFIType.ptr,
	},

	lw_pty_spawn: {
		args: [FFIType.ptr, FFIType.ptr, FFIType.u16, FFIType.u16],
		returns: FFIType.ptr,
	},
	lw_pty_write: {
		args: [FFIType.ptr, FFIType.ptr, FFIType.u64],
		returns: FFIType.i32,
	},
	lw_pty_read: { args: [FFIType.ptr], returns: FFIType.ptr },
	lw_pty_resize: {
		args: [FFIType.ptr, FFIType.u16, FFIType.u16],
		returns: FFIType.i32,
	},
	lw_pty_is_alive: { args: [FFIType.ptr], returns: FFIType.i32 },
	lw_pty_destroy: { args: [FFIType.ptr], returns: FFIType.void },

	lw_dpapi_protect: { args: [FFIType.ptr, FFIType.u64], returns: FFIType.ptr },
	lw_dpapi_unprotect: { args: [FFIType.ptr], returns: FFIType.ptr },

	lw_reg_get_string: { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.ptr },
	lw_reg_set_string: {
		args: [FFIType.ptr, FFIType.ptr, FFIType.ptr],
		returns: FFIType.i32,
	},
	lw_reg_delete_value: { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.i32 },
	lw_get_machine_guid: { args: [], returns: FFIType.ptr },
});

function readOwnedString(p: Pointer | number | bigint | null): string {
	if (!p) return "";
	const ptrVal = p as Pointer;
	try {
		return new CString(ptrVal).toString();
	} finally {
		lib.symbols.lw_free_string(ptrVal);
	}
}

export class NativePieceTable {
	private handle: Pointer | null;

	private constructor(handle: Pointer) {
		this.handle = handle;
	}

	static fromText(text: string): NativePieceTable {
		const c = toCString(text);
		const h = lib.symbols.lw_pt_create(c.ptr, c.byteLen) as Pointer | null;
		if (!h) throw new Error("Failed to allocate native PieceTable");
		return new NativePieceTable(h);
	}

	static fromFile(filePath: string): NativePieceTable {
		const c = toCString(filePath);
		const h = lib.symbols.lw_pt_create_from_file(c.ptr) as Pointer | null;
		if (!h) {
			throw new Error(`Native PieceTable failed to map file: ${filePath}`);
		}
		return new NativePieceTable(h);
	}

	insert(bytePos: number, text: string): boolean {
		if (!this.handle) return false;
		const c = toCString(text);
		return lib.symbols.lw_pt_insert(this.handle, bytePos, c.ptr, c.byteLen) === 0;
	}

	erase(bytePos: number, byteLen: number): boolean {
		if (!this.handle) return false;
		return lib.symbols.lw_pt_erase(this.handle, bytePos, byteLen) === 0;
	}

	length(): number {
		if (!this.handle) return 0;
		return Number(lib.symbols.lw_pt_length(this.handle));
	}

	getAllText(): string {
		if (!this.handle) return "";
		const len = this.length();
		if (len === 0) return "";
		const p = lib.symbols.lw_pt_get_text(this.handle, 0, len);
		return readOwnedString(p);
	}

	stats(): PieceTableStats {
		if (!this.handle) {
			return { length: 0, lines: 1, pieces: 0, originalBytes: 0, addBytes: 0 };
		}
		const raw = readOwnedString(lib.symbols.lw_pt_stats_json(this.handle));
		return JSON.parse(raw) as PieceTableStats;
	}

	saveFile(filePath: string): boolean {
		if (!this.handle) return false;
		const c = toCString(filePath);
		return lib.symbols.lw_pt_save_file(this.handle, c.ptr) === 0;
	}

	destroy(): void {
		if (this.handle) {
			lib.symbols.lw_pt_destroy(this.handle);
			this.handle = null;
		}
	}
}

export function getCoreVersion(): string {
	const p = lib.symbols.lw_version() as Pointer | null;
	return p ? new CString(p).toString() : "unknown";
}

export function evalWren(script: string, bufferText: string): WrenEvalResult {
	const cScript = toCString(script);
	const cBuf = toCString(bufferText);
	const json = readOwnedString(lib.symbols.lw_wren_eval(cScript.ptr, cBuf.ptr));
	return JSON.parse(json) as WrenEvalResult;
}

export function listWorkspaceFiles(rootPath: string, maxFiles = 5000): string[] {
	const cRoot = toCString(rootPath);
	const json = readOwnedString(
		lib.symbols.lw_list_workspace_files(cRoot.ptr, maxFiles),
	);
	return JSON.parse(json) as string[];
}

export function searchWorkspace(
	rootPath: string,
	query: string,
	caseSensitive: boolean,
	useRegex: boolean,
	maxResults = 400,
): SearchResult {
	const cRoot = toCString(rootPath);
	const cQuery = toCString(query);
	const json = readOwnedString(
		lib.symbols.lw_search_workspace(
			cRoot.ptr,
			cQuery.ptr,
			caseSensitive ? 1 : 0,
			useRegex ? 1 : 0,
			maxResults,
		),
	);
	return JSON.parse(json) as SearchResult;
}

export function getCppOutline(source: string): CppOutlineResult {
	const cSrc = toCString(source);
	const json = readOwnedString(
		lib.symbols.lw_cpp_outline(cSrc.ptr, cSrc.byteLen),
	);
	return JSON.parse(json) as CppOutlineResult;
}

export class NativeConPty {
	private handle: Pointer | null;

	private constructor(handle: Pointer) {
		this.handle = handle;
	}

	static spawn(
		cwd: string,
		cols: number,
		rows: number,
		shellCmd = "powershell.exe -NoLogo",
	): NativeConPty {
		const cCwd = toCString(cwd);
		const cCmd = toCString(shellCmd);
		const h = lib.symbols.lw_pty_spawn(cCwd.ptr, cCmd.ptr, cols, rows) as Pointer | null;
		if (!h) throw new Error("Failed to spawn Windows ConPTY session");
		return new NativeConPty(h);
	}

	write(data: string): boolean {
		if (!this.handle) return false;
		const c = toCString(data);
		return lib.symbols.lw_pty_write(this.handle, c.ptr, c.byteLen) === 0;
	}

	read(): string {
		if (!this.handle) return "";
		return readOwnedString(lib.symbols.lw_pty_read(this.handle));
	}

	resize(cols: number, rows: number): boolean {
		if (!this.handle) return false;
		return lib.symbols.lw_pty_resize(this.handle, cols, rows) === 0;
	}

	isAlive(): boolean {
		if (!this.handle) return false;
		return lib.symbols.lw_pty_is_alive(this.handle) === 1;
	}

	destroy(): void {
		if (this.handle) {
			lib.symbols.lw_pty_destroy(this.handle);
			this.handle = null;
		}
	}
}

export function dpapiProtect(plaintext: string): string {
	if (!plaintext) return "";
	const c = toCString(plaintext);
	return readOwnedString(lib.symbols.lw_dpapi_protect(c.ptr, c.byteLen));
}

export function dpapiUnprotect(cipher: string): string {
	if (!cipher) return "";
	const c = toCString(cipher);
	return readOwnedString(lib.symbols.lw_dpapi_unprotect(c.ptr));
}

export function regGetString(subkey: string, valueName: string): string {
	const cSub = toCString(subkey);
	const cName = toCString(valueName);
	return readOwnedString(lib.symbols.lw_reg_get_string(cSub.ptr, cName.ptr));
}

export function regSetString(
	subkey: string,
	valueName: string,
	value: string,
): boolean {
	const cSub = toCString(subkey);
	const cName = toCString(valueName);
	const cVal = toCString(value);
	return lib.symbols.lw_reg_set_string(cSub.ptr, cName.ptr, cVal.ptr) === 0;
}

export function regDeleteValue(subkey: string, valueName: string): boolean {
	const cSub = toCString(subkey);
	const cName = toCString(valueName);
	return lib.symbols.lw_reg_delete_value(cSub.ptr, cName.ptr) === 0;
}

export function getMachineGuid(): string {
	return readOwnedString(lib.symbols.lw_get_machine_guid());
}
