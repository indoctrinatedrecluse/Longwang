export type ExtensionKind = "builtin" | "lwext-pack" | "native-dll";
export type ExtensionCategory =
	| "language"
	| "ui-editor"
	| "ui-ide"
	| "tooling"
	| "theme-helper";
export type ExtensionStatus = "active" | "disabled" | "license-locked" | "error";
export type LicenseTier = "community" | "pro" | "enterprise";
export type ConflictResolutionStrategy =
	| "user-first"
	| "native-first"
	| "builtin-first";

export interface ExtensionLicenseInfo {
	tier: LicenseTier;
	entitled: boolean;
	requiresPaid?: boolean;
	featureGate?: string;
	licenseKeyHint?: string;
}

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

export interface ExtensionLanguageContribution {
	id: string;
	name: string;
	fileExtensions: string[];
	grammarId: string;
	lspLanguageId?: string;
	lspServerCommand?: string;
	lspServerArgs?: string[];
	runnerId?: string;
}

export interface ExtensionUiSlotContribution {
	id: string;
	title: string;
	location:
		| "sidebar"
		| "bottom-panel"
		| "editor-overlay"
		| "cpp-ide-tab"
		| "statusbar";
	mode: "general" | "cpp-ide" | "both";
	description: string;
}

export interface ExtensionContribution {
	commands?: ExtensionCommandContribution[];
	snippets?: ExtensionSnippetContribution[];
	keybindings?: ExtensionKeybindingContribution[];
	languages?: ExtensionLanguageContribution[];
	uiSlots?: ExtensionUiSlotContribution[];
}

export interface LongwangExtensionRecord {
	id: string;
	name: string;
	hanzi?: string;
	version: string;
	author: string;
	description: string;
	kind: ExtensionKind;
	category?: ExtensionCategory;
	license?: ExtensionLicenseInfo;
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
	resourceType:
		| "capability"
		| "command"
		| "snippet"
		| "keybinding"
		| "language"
		| "grammar"
		| "ui-slot";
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

export interface ResolvedLanguageEntry extends ExtensionLanguageContribution {
	extensionId: string;
}

export interface ResolvedUiSlotEntry extends ExtensionUiSlotContribution {
	extensionId: string;
}

export interface ResolvedGrammarBinding {
	fileExt: string;
	grammarId: string;
	languageId: string;
	label: string;
	extensionId: string;
}

export interface ExtensionResolutionSummary {
	strategy: ConflictResolutionStrategy;
	resolvedCapabilities: Record<string, string>;
	resolvedCommands: ResolvedCommandEntry[];
	resolvedSnippets: ResolvedSnippetEntry[];
	resolvedLanguages: ResolvedLanguageEntry[];
	resolvedUiSlots: ResolvedUiSlotEntry[];
	resolvedGrammars: Record<string, ResolvedGrammarBinding>;
	conflicts: ExtensionConflictRecord[];
}
