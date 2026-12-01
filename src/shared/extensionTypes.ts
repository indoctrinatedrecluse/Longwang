export type ExtensionKind = "builtin" | "lwext-pack" | "native-dll";
export type ExtensionStatus = "active" | "disabled" | "error";

export interface ExtensionContribution {
	commands?: Array<{ id: string; title: string; wrenScript?: string }>;
	snippets?: Array<{ label: string; detail: string; body: string; languages: string[] }>;
}

export interface LongwangExtensionRecord {
	id: string;
	name: string;
	hanzi?: string;
	version: string;
	author: string;
	description: string;
	kind: ExtensionKind;
	sourcePath: string;
	enabled: boolean;
	status: ExtensionStatus;
	error?: string;
	capabilities: string[];
	contributions?: ExtensionContribution;
}

export interface ExtensionLogEntry {
	timestamp: string;
	extensionId: string;
	level: "info" | "warn" | "error";
	message: string;
}
