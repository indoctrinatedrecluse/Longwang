export type ExtensionKind = "builtin" | "lwext-pack" | "native-dll";
export type ExtensionStatus = "active" | "disabled" | "error";
export type ConflictResolutionStrategy =
	| "user-first"
	| "native-first"
	| "builtin-first";

export interface ExtensionCommandContribution {
	id: string;
	title: string;
	wrenScript?: string;
	shortcut?: string;
}

export interface ExtensionSnippetContribution {
	label: string;
	detail: string;
	body: string;
	languages: string[];
}

export interface ExtensionKeybindingContribution {
	key: string;
	commandId: string;
}

export interface ExtensionContribution {
	commands?: ExtensionCommandContribution[];
	snippets?: ExtensionSnippetContribution[];
	keybindings?: ExtensionKeybindingContribution[];
}

export interface LongwangExtensionRecord {
	id: string;
	name: string;
	hanzi?: string;
	version: string;
	author: string;
	description: string;
	kind: ExtensionKind;
	priority: number;
	sourcePath: string;
	enabled: boolean;
	status: ExtensionStatus;
	error?: string;
	activationEvents: string[];
	provides: string[];
	capabilities: string[];
	contributions?: ExtensionContribution;
}

export interface ExtensionLogEntry {
	timestamp: string;
	extensionId: string;
	level: "info" | "warn" | "error";
	message: string;
}

export interface ExtensionConflictContender {
	extensionId: string;
	extensionName: string;
	kind: ExtensionKind;
	effectivePriority: number;
}

export interface ExtensionConflictRecord {
	key: string;
	resourceType: "capability" | "command" | "snippet" | "keybinding";
	resourceName: string;
	contenders: ExtensionConflictContender[];
	winnerId: string;
	resolutionMode: "user-pin" | "strategy";
	reason: string;
}

export interface ResolvedCommandEntry extends ExtensionCommandContribution {
	extensionId: string;
}

export interface ResolvedSnippetEntry extends ExtensionSnippetContribution {
	extensionId: string;
}

export interface ExtensionResolutionSummary {
	strategy: ConflictResolutionStrategy;
	resolvedCapabilities: Record<string, string>;
	resolvedCommands: ResolvedCommandEntry[];
	resolvedSnippets: ResolvedSnippetEntry[];
	conflicts: ExtensionConflictRecord[];
}
