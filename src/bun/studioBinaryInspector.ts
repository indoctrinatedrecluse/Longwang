import { existsSync, openSync, readFileSync, readSync, statSync, closeSync } from "node:fs";
import { extname, join } from "node:path";
import type {
	BinaryFileEntry,
	BinaryInspectionResult,
	PeSectionInfo,
} from "../shared/studioTypes";
import { listWorkspaceFiles } from "./nativeCore";
import { resolveToolchains } from "./toolchainResolver";

const BIN_EXTS = new Set([".exe", ".dll", ".lib", ".obj", ".o", ".so", ".a"]);

export function discoverWorkspaceBinaries(rootPath: string): BinaryFileEntry[] {
	const files = listWorkspaceFiles(rootPath);
	const out: BinaryFileEntry[] = [];
	for (const rel of files) {
		const ext = extname(rel).toLowerCase();
		if (!BIN_EXTS.has(ext)) continue;
		const abs = join(rootPath, rel);
		try {
			out.push({
				path: abs,
				relPath: rel,
				sizeBytes: statSync(abs).size,
				ext,
			});
		} catch {}
	}
	return out.slice(0, 80);
}

function rvaToFileOffset(
	rva: number,
	sections: Array<{ vAddr: number; vSize: number; rawSize: number; rawPtr: number }>,
): number | null {
	for (const s of sections) {
		const span = Math.max(s.vSize, s.rawSize);
		if (rva >= s.vAddr && rva < s.vAddr + span) {
			return s.rawPtr + (rva - s.vAddr);
		}
	}
	return null;
}

function readCString(buf: Buffer, off: number): string {
	if (off < 0 || off >= buf.length) return "";
	let end = off;
	while (end < buf.length && buf[end] !== 0 && end - off < 160) {
		end++;
	}
	return buf.toString("ascii", off, end);
}

export function formatHexPage(
	filePath: string,
	offset = 0,
	length = 256,
): string {
	const size = statSync(filePath).size;
	const safeOff = Math.max(0, Math.min(offset, Math.max(0, size - 1)));
	const len = Math.min(length, size - safeOff);
	const buf = Buffer.alloc(len);
	const fd = openSync(filePath, "r");
	try {
		readSync(fd, buf, 0, len, safeOff);
	} finally {
		closeSync(fd);
	}
	const lines: string[] = [];
	for (let i = 0; i < buf.length; i += 16) {
		const chunk = buf.subarray(i, Math.min(i + 16, buf.length));
		const addr = (safeOff + i).toString(16).padStart(8, "0");
		const hex = [...chunk].map((b) => b.toString(16).padStart(2, "0")).join(" ").padEnd(47, " ");
		const ascii = [...chunk]
			.map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : "."))
			.join("");
		lines.push(`${addr}  ${hex}  |${ascii}|`);
	}
	return lines.join("\n");
}

export function inspectBinaryFile(
	filePath: string,
	hexOffset = 0,
	includeDisasm = false,
): BinaryInspectionResult {
	if (!existsSync(filePath)) {
		return {
			ok: false,
			filePath,
			fileSize: 0,
			format: "Unknown",
			machine: "none",
			sections: [],
			imports: [],
			exports: [],
			hexPage: "",
			hexOffset: 0,
			error: `Binary not found: ${filePath}`,
		};
	}

	const fileSize = statSync(filePath).size;
	const hexPage = formatHexPage(filePath, hexOffset, 256);

	// Read up to 4MB for fast PE header/imports/exports parsing
	const buf =
		fileSize <= 4 * 1024 * 1024
			? readFileSync(filePath)
			: (() => {
					const b = Buffer.alloc(1024 * 1024);
					const fd = openSync(filePath, "r");
					try {
						readSync(fd, b, 0, b.length, 0);
					} finally {
						closeSync(fd);
					}
					return b;
				})();

	let format: BinaryInspectionResult["format"] = "Unknown";
	let machine = "Unknown";
	let subsystem: string | undefined;
	let entryPointRva: string | undefined;
	let imageBase: string | undefined;
	let timestamp: string | undefined;
	const sections: PeSectionInfo[] = [];
	const imports: string[] = [];
	const exports: string[] = [];

	if (buf.length >= 64 && buf[0] === 0x4d && buf[1] === 0x5a) {
		const peOff = buf.readUInt32LE(0x3c);
		if (peOff + 24 < buf.length && buf.toString("ascii", peOff, peOff + 4) === "PE\0\0") {
			const coff = peOff + 4;
			const machCode = buf.readUInt16LE(coff);
			machine =
				machCode === 0x8664
					? "x86_64 (AMD64)"
					: machCode === 0x014c
						? "x86 (I386)"
						: machCode === 0xaa64
							? "ARM64"
							: `0x${machCode.toString(16)}`;
			const numSections = buf.readUInt16LE(coff + 2);
			const ts = buf.readUInt32LE(coff + 4);
			timestamp = new Date(ts * 1000).toISOString();
			const optSize = buf.readUInt16LE(coff + 16);
			const optOff = coff + 20;
			const magic = buf.readUInt16LE(optOff);
			const isPePlus = magic === 0x020b;
			format = isPePlus ? "PE32+" : "PE32";
			entryPointRva = `0x${buf.readUInt32LE(optOff + 16).toString(16)}`;
			imageBase = isPePlus
				? `0x${buf.readBigUInt64LE(optOff + 24).toString(16)}`
				: `0x${buf.readUInt32LE(optOff + 28).toString(16)}`;
			const subCode = buf.readUInt16LE(optOff + 68);
			subsystem =
				subCode === 3
					? "Windows CUI (Console)"
					: subCode === 2
						? "Windows GUI"
						: `Subsystem ${subCode}`;

			const secOff = optOff + optSize;
			const rawSections: Array<{ vAddr: number; vSize: number; rawSize: number; rawPtr: number }> = [];
			for (let i = 0; i < numSections && secOff + (i + 1) * 40 <= buf.length; i++) {
				const s = secOff + i * 40;
				const name = buf.toString("ascii", s, s + 8).replace(/\0+$/, "");
				const vSize = buf.readUInt32LE(s + 8);
				const vAddr = buf.readUInt32LE(s + 12);
				const rawSize = buf.readUInt32LE(s + 16);
				const rawPtr = buf.readUInt32LE(s + 20);
				const chars = buf.readUInt32LE(s + 36);
				rawSections.push({ vAddr, vSize, rawSize, rawPtr });
				sections.push({
					name: name || `.sec${i}`,
					virtualAddress: `0x${vAddr.toString(16)}`,
					virtualSize: vSize,
					rawSize,
					characteristics: `0x${chars.toString(16)}`,
				});
			}

			// Parse Data Directories for Exports (0) and Imports (1)
			const ddBase = isPePlus ? optOff + 112 : optOff + 96;
			if (ddBase + 16 <= buf.length) {
				const expRva = buf.readUInt32LE(ddBase);
				const expFileOff = expRva ? rvaToFileOffset(expRva, rawSections) : null;
				if (expFileOff !== null && expFileOff + 40 <= buf.length) {
					const numNames = Math.min(200, buf.readUInt32LE(expFileOff + 24));
					const namesRva = buf.readUInt32LE(expFileOff + 32);
					const namesOff = rvaToFileOffset(namesRva, rawSections);
					if (namesOff !== null) {
						for (let i = 0; i < numNames && namesOff + i * 4 + 4 <= buf.length; i++) {
							const strRva = buf.readUInt32LE(namesOff + i * 4);
							const strOff = rvaToFileOffset(strRva, rawSections);
							if (strOff !== null) {
								const fnName = readCString(buf, strOff);
								if (fnName) exports.push(fnName);
							}
						}
					}
				}

				const impRva = buf.readUInt32LE(ddBase + 8);
				let impOff = impRva ? rvaToFileOffset(impRva, rawSections) : null;
				if (impOff !== null) {
					for (let i = 0; i < 64 && impOff + 20 <= buf.length; i++) {
						const nameRva = buf.readUInt32LE(impOff + 12);
						if (!nameRva) break;
						const nameOff = rvaToFileOffset(nameRva, rawSections);
						if (nameOff !== null) {
							const dll = readCString(buf, nameOff);
							if (dll) imports.push(dll);
						}
						impOff += 20;
					}
				}
			}
		}
	} else if (buf.length >= 20 && buf[0] === 0x7f && buf.toString("ascii", 1, 4) === "ELF") {
		format = "ELF";
		machine = buf[4] === 2 ? "64-bit ELF" : "32-bit ELF";
	} else if (buf.length >= 8 && buf.toString("ascii", 0, 7) === "!<arch>") {
		format = "COFF/Archive";
		machine = "Static Library (.lib / .a)";
	}

	let disassembly: string | undefined;
	if (includeDisasm) {
		const tc = resolveToolchains();
		if (tc.objdumpPath) {
			const args = tc.cppfiltPath
				? ["-d", "-C", "--start-address=0", filePath]
				: ["-d", filePath];
			try {
				const res = Bun.spawnSync([tc.objdumpPath, ...args], {
					stdout: "pipe",
					stderr: "pipe",
				});
				const raw = res.stdout.toString();
				disassembly = raw.split(/\r?\n/).slice(0, 140).join("\n");
			} catch {}
		} else if (tc.dumpbinPath) {
			try {
				const res = Bun.spawnSync([tc.dumpbinPath, "/DISASM", filePath], {
					stdout: "pipe",
					stderr: "pipe",
				});
				disassembly = res.stdout.toString().split(/\r?\n/).slice(0, 140).join("\n");
			} catch {}
		} else {
			disassembly = "No objdump.exe / llvm-objdump.exe / dumpbin.exe detected by Toolchain Resolver.";
		}
	}

	return {
		ok: true,
		filePath,
		fileSize,
		format,
		machine,
		subsystem,
		entryPointRva,
		imageBase,
		timestamp,
		sections,
		imports,
		exports,
		disassembly,
		hexPage,
		hexOffset,
	};
}
