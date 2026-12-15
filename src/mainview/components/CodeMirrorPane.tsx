import {
	autocompletion,
	closeBrackets,
	closeBracketsKeymap,
	completionKeymap,
	snippetCompletion,
	type Completion,
	type CompletionContext,
} from "@codemirror/autocomplete";
import {
	defaultKeymap,
	history,
	historyKeymap,
	indentWithTab,
} from "@codemirror/commands";
import {
	bracketMatching,
	foldGutter,
	foldKeymap,
	indentOnInput,
	indentUnit,
} from "@codemirror/language";
import { lintGutter, setDiagnostics, type Diagnostic } from "@codemirror/lint";
import {
	highlightSelectionMatches,
	searchKeymap,
	selectNextOccurrence,
	selectSelectionMatches,
} from "@codemirror/search";
import { Compartment, EditorState } from "@codemirror/state";
import {
	EditorView,
	drawSelection,
	dropCursor,
	highlightActiveLine,
	highlightActiveLineGutter,
	highlightWhitespace,
	hoverTooltip,
	keymap,
	lineNumbers,
	rectangularSelection,
} from "@codemirror/view";
import { showMinimap } from "@replit/codemirror-minimap";
import { For, Show, createEffect, createSignal, onCleanup, onMount } from "solid-js";
import type {
	LongwangExtensionRecord,
	ResolvedGrammarBinding,
	ResolvedSnippetEntry,
} from "../../shared/extensionTypes";
import { isCppSourceOrHeader, isMarkdownFile } from "../../shared/ideTypes";
import type { CppSymbolItem, LspDiagnostic } from "../../shared/rpcSchema";
import type { LongwangTheme } from "../../shared/themeTypes";
import { abyssalHighlightStyle, resolveLanguage } from "../lib/cmLanguage";
import {
	buildDebugExtensions,
	setBreakpointsEffect,
	setDebugLineEffect,
} from "../lib/debugGutter";
import {
	bracketPairColorization,
	extractStickyScopes,
	indentGuidesPlugin,
	inlineColorSwatchesPlugin,
	type StickyScopeHeader,
} from "../lib/editorQolExtensions";
import {
	createInlineGhostExtension,
	setGhostSuggestionEffect,
} from "../lib/inlineGhost";
import { hostRpc } from "../lib/rpcClient";
import { buildSyntaxExtension } from "../lib/themeEngine";

export interface IncrementalChange {
	bytePos: number;
	byteDeleteLen: number;
	charPos: number;
	charDeleteLen: number;
	insertText: string;
}

export interface CodeMirrorPaneProps {
	filePath: string;
	initialText: string;
	externalVersion: number;
	externalText: string;
	diagnostics: LspDiagnostic[];
	activeTheme: LongwangTheme | null;
	extensions: LongwangExtensionRecord[];
	resolvedSnippets?: ResolvedSnippetEntry[];
	resolvedGrammars?: Record<string, ResolvedGrammarBinding>;
	languageOverride?: string | null;
	minimapEnabled?: boolean;
	breakpoints?: number[];
	debugLine?: number | null;
	wordWrap: boolean;
	fontSize: number;
	showWhitespace?: boolean;
	indentSize?: number;
	indentWithTabs?: boolean;
	stickyScroll?: boolean;
	symbols?: CppSymbolItem[];
	inlineAiEnabled?: boolean;
	jumpToLine?: { line: number; col: number; nonce: number } | null;
	onBufferChange: (
		filePath: string,
		fullText: string,
		changes: IncrementalChange[],
	) => void;
	onCursorChange: (
		line: number,
		col: number,
		selectionLen: number,
		cursorCount?: number,
	) => void;
	onSaveRequest: () => void;
	onGoToDefinition?: (symbol: string) => void;
	onFindReferences?: (symbol: string) => void;
	onRenameSymbol?: (symbol: string) => void;
	onFormatDocument?: () => void;
	onRunCppFile?: (path: string) => void;
	onDebugCppFile?: (path: string) => void;
	onOpenMarkdownPreview?: (path: string) => void;
	onToggleBreakpoint?: (line: number) => void;
	onRequestInlineCompletion?: (params: {
		filePath: string;
		languageId: string;
		prefix: string;
		suffix: string;
	}) => Promise<string | null>;
}

const encoder = new TextEncoder();

function utf8ByteLength(str: string): number {
	return encoder.encode(str).byteLength;
}

export default function CodeMirrorPane(props: CodeMirrorPaneProps) {
	let hostEl!: HTMLDivElement;
	let view: EditorView | undefined;
	const languageCompartment = new Compartment();
	const syntaxCompartment = new Compartment();
	const wrapCompartment = new Compartment();
	const fontCompartment = new Compartment();
	const minimapCompartment = new Compartment();
	const whitespaceCompartment = new Compartment();
	const indentUnitCompartment = new Compartment();
	const indentGuideCompartment = new Compartment();

	let currentPath = "";
	let lastExternalVersion = -1;
	let suppressUpdate = false;
	const [syntaxSettled, setSyntaxSettled] = createSignal(false);
	const [stickyScopes, setStickyScopes] = createSignal<StickyScopeHeader[]>([]);
	const [editorCtxMenu, setEditorCtxMenu] = createSignal<{ x: number; y: number } | null>(null);
	let settleTimer: ReturnType<typeof setTimeout> | undefined;
	let inlineTimer: ReturnType<typeof setTimeout> | undefined;
	let inlineSeq = 0;

	async function triggerInlineCompletion() {
		if (!view || !props.inlineAiEnabled || !props.onRequestInlineCompletion) return;
		const mainSel = view.state.selection.main;
		if (!mainSel.empty) return;
		const pos = mainSel.head;
		const docText = view.state.doc.toString();
		if (docText.trim().length < 3) return;
		const reqSeq = ++inlineSeq;
		const reqPath = props.filePath;
		const langId = resolveLanguage(reqPath, props.resolvedGrammars ?? {}, props.languageOverride).languageId;
		const prefix = docText.slice(Math.max(0, pos - 2400), pos);
		const suffix = docText.slice(pos, Math.min(docText.length, pos + 800));
		const suggestion = await props.onRequestInlineCompletion({
			filePath: reqPath,
			languageId: langId,
			prefix,
			suffix,
		});
		if (
			!view ||
			!props.inlineAiEnabled ||
			reqSeq !== inlineSeq ||
			props.filePath !== reqPath ||
			view.state.selection.main.head !== pos ||
			!suggestion
		) {
			return;
		}
		view.dispatch({
			effects: setGhostSuggestionEffect.of({ pos, text: suggestion }),
		});
	}

	function scheduleInlineCompletion() {
		clearTimeout(inlineTimer);
		inlineSeq++;
		if (!props.inlineAiEnabled || !props.onRequestInlineCompletion) return;
		inlineTimer = setTimeout(() => {
			void triggerInlineCompletion();
		}, 550);
	}

	function scheduleSyntaxSettle() {
		setSyntaxSettled(false);
		clearTimeout(settleTimer);
		settleTimer = setTimeout(() => {
			setSyntaxSettled(true);
		}, 260);
	}

	function getSnippetCompletions(languageId: string): Completion[] {
		if (props.resolvedSnippets && props.resolvedSnippets.length > 0) {
			return props.resolvedSnippets
				.filter((snip) => snip.languages.includes(languageId))
				.map((snip) =>
					snippetCompletion(snip.body, {
						label: snip.label,
						detail: `${snip.detail} · ${snip.extensionId}`,
						type: "snippet",
					}),
				);
		}
		const activeExts = props.extensions.filter((e) => e.enabled);
		const out: Completion[] = [];
		for (const ext of activeExts) {
			for (const snip of ext.contributions?.snippets ?? []) {
				if (snip.languages.includes(languageId)) {
					out.push(
						snippetCompletion(snip.body, {
							label: snip.label,
							detail: snip.detail,
							type: "snippet",
						}),
					);
				}
			}
		}
		return out;
	}

	const completionSource = async (context: CompletionContext) => {
		const word = context.matchBefore(/[\w$./:~-]+/);
		const lineInfo = context.state.doc.lineAt(context.pos);
		const linePrefix = lineInfo.text.slice(0, context.pos - lineInfo.from);
		const isIncludeCtx = /#include\s*[<"][^>"]*$/.test(linePrefix);
		if (!word && !isIncludeCtx && !context.explicit) return null;

		const lang = resolveLanguage(props.filePath, props.resolvedGrammars, props.languageOverride).languageId;
		const [{ items }, snippets] = await Promise.all([
			hostRpc.lspCompletion({
				languageId: lang,
				filePath: props.filePath,
				line: lineInfo.number - 1,
				character: context.pos - lineInfo.from,
				text: context.state.doc.toString(),
			}),
			Promise.resolve(getSnippetCompletions(lang)),
		]);

		const lspOptions: Completion[] = items.map((item) => ({
			label: item.label,
			detail: item.detail,
			apply: item.insertText ?? item.label,
		}));

		const merged = [...snippets, ...lspOptions];
		if (!merged.length) return null;
		return {
			from: word ? word.from : context.pos,
			options: merged,
		};
	};

	const lspHover = hoverTooltip(async (editorView, pos) => {
		const lang = resolveLanguage(props.filePath, props.resolvedGrammars, props.languageOverride).languageId;
		const lineInfo = editorView.state.doc.lineAt(pos);
		const { markdown: md } = await hostRpc.lspHover({
			languageId: lang,
			filePath: props.filePath,
			line: lineInfo.number - 1,
			character: pos - lineInfo.from,
			text: editorView.state.doc.toString(),
		});
		if (!md) return null;
		return {
			pos,
			above: true,
			create() {
				const dom = document.createElement("div");
				dom.className =
					"max-w-md px-3 py-2 text-xs font-mono-code rounded-md border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] text-[var(--lw-text)] shadow-xl whitespace-pre-wrap";
				dom.textContent = md;
				return { dom };
			},
		};
	});

	function createFontTheme(px: number) {
		return EditorView.theme({
			"&": { fontSize: `${px}px` },
		});
	}

	function updateStickyScopes() {
		if (!view || props.stickyScroll === false) {
			setStickyScopes([]);
			return;
		}
		const rect = view.scrollDOM.getBoundingClientRect();
		const topBlock = view.lineBlockAtHeight(view.scrollDOM.scrollTop + 4);
		const topLine = view.state.doc.lineAt(topBlock.from).number;
		if (topLine <= 1 || rect.height < 40) {
			setStickyScopes([]);
			return;
		}
		const lines = view.state.doc.toString().split(/\r?\n/);
		setStickyScopes(extractStickyScopes(lines, topLine, props.symbols));
	}

	function wordAtMainCursor(editorView: EditorView): string {
		const pos = editorView.state.selection.main.head;
		const range = editorView.state.wordAt(pos);
		if (!range) return "";
		return editorView.state.doc.sliceString(range.from, range.to);
	}

	function triggerGoToDefinition(editorView: EditorView): boolean {
		if (!props.onGoToDefinition) return false;
		const word = wordAtMainCursor(editorView);
		if (word) {
			props.onGoToDefinition(word);
			return true;
		}
		return false;
	}

	function triggerFindReferences(editorView: EditorView): boolean {
		if (!props.onFindReferences) return false;
		const word = wordAtMainCursor(editorView);
		if (word) {
			props.onFindReferences(word);
			return true;
		}
		return false;
	}

	function triggerRenameSymbol(editorView: EditorView): boolean {
		if (!props.onRenameSymbol) return false;
		const word = wordAtMainCursor(editorView);
		if (word) {
			props.onRenameSymbol(word);
			return true;
		}
		return false;
	}

	function createMinimapExtension(enabled: boolean) {
		if (!enabled) return [];
		return showMinimap.compute(["doc"], () => ({
			create: () => {
				const dom = document.createElement("div");
				dom.className = "lw-minimap-host";
				return { dom };
			},
			displayText: "characters",
			showOverlay: "always",
		}));
	}

	function createStateForFile(_filePath: string, text: string): EditorState {
		return EditorState.create({
			doc: text,
			extensions: [
				buildDebugExtensions((ln) => props.onToggleBreakpoint?.(ln)),
				lineNumbers(),
				highlightActiveLineGutter(),
				foldGutter(),
				drawSelection(),
				dropCursor(),
				EditorState.allowMultipleSelections.of(true),
				indentOnInput(),
				bracketMatching(),
				closeBrackets(),
				rectangularSelection(),
				highlightActiveLine(),
				highlightSelectionMatches(),
				bracketPairColorization(),
				inlineColorSwatchesPlugin(),
				history(),
				lintGutter(),
				// Deferred until startup & Lezer settle so no premature red underlines appear while launching
				syntaxCompartment.of([]),
				languageCompartment.of([]),
				wrapCompartment.of(props.wordWrap ? EditorView.lineWrapping : []),
				fontCompartment.of(createFontTheme(props.fontSize)),
				minimapCompartment.of(createMinimapExtension(Boolean(props.minimapEnabled))),
				whitespaceCompartment.of(props.showWhitespace ? highlightWhitespace() : []),
				indentUnitCompartment.of(
					indentUnit.of(
						props.indentWithTabs ? "\t" : " ".repeat(Math.max(2, props.indentSize ?? 4)),
					),
				),
				indentGuideCompartment.of(indentGuidesPlugin(props.indentSize ?? 4)),
				autocompletion({
					override: [completionSource],
				}),
				createInlineGhostExtension(() => {
					void triggerInlineCompletion();
				}),
				lspHover,
				keymap.of([
					...closeBracketsKeymap,
					...defaultKeymap,
					...searchKeymap,
					...historyKeymap,
					...foldKeymap,
					...completionKeymap,
					indentWithTab,
					{
						key: "Mod-d",
						run: selectNextOccurrence,
					},
					{
						key: "Mod-Shift-l",
						run: selectSelectionMatches,
					},
					{
						key: "Mod-s",
						run: () => {
							props.onSaveRequest();
							return true;
						},
					},
					{
						key: "F12",
						run: triggerGoToDefinition,
					},
					{
						key: "Shift-F12",
						run: triggerFindReferences,
					},
					{
						key: "F2",
						run: triggerRenameSymbol,
					},
				]),
				EditorView.updateListener.of((update) => {
					if (update.selectionSet || update.docChanged) {
						const mainSel = update.state.selection.main;
						const line = update.state.doc.lineAt(mainSel.head);
						props.onCursorChange(
							line.number,
							mainSel.head - line.from + 1,
							Math.abs(mainSel.to - mainSel.from),
							update.state.selection.ranges.length,
						);
					}
					if (update.docChanged || update.geometryChanged) {
						updateStickyScopes();
					}
					if (update.docChanged && !suppressUpdate) {
						const changes: IncrementalChange[] = [];
						const runningDoc = update.startState.doc;
						update.changes.iterChanges((fromA, toA, fromB, _toB, inserted) => {
							const bytePos = utf8ByteLength(
								runningDoc.sliceString(0, fromA),
							);
							const byteDeleteLen = utf8ByteLength(
								runningDoc.sliceString(fromA, toA),
							);
							const insertText = inserted.toString();
							changes.push({
								bytePos,
								byteDeleteLen,
								charPos: fromB,
								charDeleteLen: toA - fromA,
								insertText,
							});
						});
						props.onBufferChange(
							props.filePath,
							update.state.doc.toString(),
							changes,
						);
						scheduleInlineCompletion();
					} else if (update.selectionSet) {
						clearTimeout(inlineTimer);
						inlineSeq++;
					}
				}),
			],
		});
	}

	onMount(() => {
		currentPath = props.filePath;
		lastExternalVersion = props.externalVersion;
		view = new EditorView({
			state: createStateForFile(props.filePath, props.initialText),
			parent: hostEl,
		});
		const onScroll = () => updateStickyScopes();
		const closeCtx = () => setEditorCtxMenu(null);
		view.scrollDOM.addEventListener("scroll", onScroll, { passive: true });
		window.addEventListener("click", closeCtx);
		onCleanup(() => {
			view?.scrollDOM.removeEventListener("scroll", onScroll);
			window.removeEventListener("click", closeCtx);
		});
		scheduleSyntaxSettle();
	});

	onCleanup(() => {
		clearTimeout(settleTimer);
		clearTimeout(inlineTimer);
		view?.destroy();
		view = undefined;
	});

	createEffect(() => {
		const enabled = Boolean(props.inlineAiEnabled);
		if (!enabled && view) {
			clearTimeout(inlineTimer);
			inlineSeq++;
			view.dispatch({ effects: setGhostSuggestionEffect.of(null) });
		}
	});

	createEffect(() => {
		const path = props.filePath;
		const text = props.initialText;
		if (!view) return;
		if (path !== currentPath) {
			currentPath = path;
			lastExternalVersion = props.externalVersion;
			suppressUpdate = true;
			view.setState(createStateForFile(path, text));
			suppressUpdate = false;
			scheduleSyntaxSettle();
		}
	});

	createEffect(() => {
		const extVer = props.externalVersion;
		const extText = props.externalText;
		if (!view) return;
		if (extVer !== lastExternalVersion && props.filePath === currentPath) {
			lastExternalVersion = extVer;
			const current = view.state.doc.toString();
			if (current !== extText) {
				suppressUpdate = true;
				view.dispatch({
					changes: { from: 0, to: current.length, insert: extText },
				});
				suppressUpdate = false;
			}
		}
	});

	createEffect(() => {
		const theme = props.activeTheme;
		const settled = syntaxSettled();
		if (!view) return;
		view.dispatch({
			effects: syntaxCompartment.reconfigure(
				settled
					? theme
						? buildSyntaxExtension(theme)
						: abyssalHighlightStyle
					: [],
			),
		});
	});

	createEffect(() => {
		const wrap = props.wordWrap;
		if (!view) return;
		view.dispatch({
			effects: wrapCompartment.reconfigure(
				wrap ? EditorView.lineWrapping : [],
			),
		});
	});

	createEffect(() => {
		const sz = props.fontSize;
		if (!view) return;
		view.dispatch({
			effects: fontCompartment.reconfigure(createFontTheme(sz)),
		});
	});

	createEffect(() => {
		const grammars = props.resolvedGrammars;
		const fp = props.filePath;
		const overrideLang = props.languageOverride ?? null;
		const settled = syntaxSettled();
		if (!view) return;
		if (!settled || (!overrideLang && (!grammars || Object.keys(grammars).length === 0))) {
			view.dispatch({ effects: languageCompartment.reconfigure([]) });
			return;
		}
		const resolved = resolveLanguage(fp, grammars, overrideLang);
		view.dispatch({
			effects: languageCompartment.reconfigure(resolved.extension),
		});
	});

	createEffect(() => {
		const enabled = Boolean(props.minimapEnabled);
		if (!view) return;
		view.dispatch({
			effects: minimapCompartment.reconfigure(createMinimapExtension(enabled)),
		});
	});

	createEffect(() => {
		const ws = Boolean(props.showWhitespace);
		if (!view) return;
		view.dispatch({
			effects: whitespaceCompartment.reconfigure(ws ? highlightWhitespace() : []),
		});
	});

	createEffect(() => {
		const sz = Math.max(2, props.indentSize ?? 4);
		const tabs = Boolean(props.indentWithTabs);
		if (!view) return;
		view.dispatch({
			effects: [
				indentUnitCompartment.reconfigure(indentUnit.of(tabs ? "\t" : " ".repeat(sz))),
				indentGuideCompartment.reconfigure(indentGuidesPlugin(sz)),
			],
		});
	});

	createEffect(() => {
		const bps = props.breakpoints ?? [];
		props.filePath;
		if (!view) return;
		view.dispatch({
			effects: setBreakpointsEffect.of(bps),
		});
	});

	createEffect(() => {
		const dbgLine = props.debugLine ?? null;
		props.filePath;
		if (!view) return;
		view.dispatch({
			effects: setDebugLineEffect.of(dbgLine),
		});
	});

	createEffect(() => {
		const diags = props.diagnostics;
		const settled = syntaxSettled();
		if (!view) return;
		if (!settled) {
			view.dispatch(setDiagnostics(view.state, []));
			return;
		}
		const doc = view.state.doc;
		const mapped: Diagnostic[] = [];
		for (const d of diags) {
			const startLine = Math.min(Math.max(1, d.line + 1), doc.lines);
			const endLine = Math.min(Math.max(1, d.endLine + 1), doc.lines);
			const fromLine = doc.line(startLine);
			const toLine = doc.line(endLine);
			const from = Math.min(fromLine.from + d.col, fromLine.to);
			const to = Math.max(from, Math.min(toLine.from + d.endCol, toLine.to));
			mapped.push({
				from,
				to,
				severity:
					d.severity === "error"
						? "error"
						: d.severity === "warning"
							? "warning"
							: "info",
				message: d.source ? `[${d.source}] ${d.message}` : d.message,
			});
		}
		view.dispatch(setDiagnostics(view.state, mapped));
	});

	createEffect(() => {
		const jump = props.jumpToLine;
		if (!jump || !view) return;
		const doc = view.state.doc;
		const lineNum = Math.min(Math.max(1, jump.line), doc.lines);
		const line = doc.line(lineNum);
		const pos = Math.min(line.from + Math.max(0, jump.col - 1), line.to);
		view.dispatch({
			selection: { anchor: pos },
			effects: EditorView.scrollIntoView(pos, { y: "center" }),
		});
		view.focus();
	});

	return (
		<div class="h-full w-full flex flex-col overflow-hidden relative">
			<Show when={props.stickyScroll !== false && stickyScopes().length > 0}>
				<div class="lw-sticky-scroll px-3 py-1 flex flex-wrap items-center gap-1.5 text-[11px] font-mono-code shrink-0 z-10">
					<For each={stickyScopes()}>
						{(scope, idx) => (
							<>
								<Show when={idx() > 0}>
									<span class="text-[var(--lw-muted)] opacity-60">›</span>
								</Show>
								<button
									type="button"
									onClick={() => {
										if (!view) return;
										const doc = view.state.doc;
										const ln = Math.min(Math.max(1, scope.line), doc.lines);
										const pos = doc.line(ln).from;
										view.dispatch({
											selection: { anchor: pos },
											effects: EditorView.scrollIntoView(pos, { y: "start" }),
										});
										view.focus();
									}}
									class="hover:text-[var(--lw-jade)] text-[var(--lw-text)] flex items-center gap-1 truncate max-w-[18rem]"
									title={`Jump to ${scope.kind} ${scope.label} (L${scope.line})`}
								>
									<span class="text-[9px] uppercase text-[var(--lw-amber)] opacity-80">
										{scope.kind}
									</span>
									<span>{scope.label}</span>
								</button>
							</>
						)}
					</For>
				</div>
			</Show>
			<div
				ref={hostEl}
				onContextMenu={(e) => {
					e.preventDefault();
					setEditorCtxMenu({ x: e.clientX, y: e.clientY });
				}}
				class="flex-1 min-h-0 w-full overflow-hidden"
			/>
			<Show when={editorCtxMenu()}>
				{(pos) => (
					<div
						onClick={(e) => e.stopPropagation()}
						style={{ left: `${pos().x}px`, top: `${pos().y}px` }}
						class="fixed z-[95] w-60 rounded-[var(--lw-radius)] border border-[var(--lw-menu-border)] bg-[var(--lw-menu-bg)] py-1 shadow-2xl text-xs backdrop-blur-xl"
					>
						<button
							type="button"
							onClick={() => {
								if (view) triggerGoToDefinition(view);
								setEditorCtxMenu(null);
							}}
							class="w-full px-3 py-1.5 text-left hover:bg-[var(--lw-menu-hover)] flex items-center justify-between"
						>
							<span>Go to Definition</span>
							<span class="text-[10px] text-[var(--lw-muted)]">F12</span>
						</button>
						<Show when={props.onFindReferences}>
							<button
								type="button"
								onClick={() => {
									if (view) triggerFindReferences(view);
									setEditorCtxMenu(null);
								}}
								class="w-full px-3 py-1.5 text-left hover:bg-[var(--lw-menu-hover)] flex items-center justify-between"
							>
								<span>Find References</span>
								<span class="text-[10px] text-[var(--lw-muted)]">Shift+F12</span>
							</button>
						</Show>
						<Show when={props.onFormatDocument}>
							<button
								type="button"
								onClick={() => {
									props.onFormatDocument?.();
									setEditorCtxMenu(null);
								}}
								class="w-full px-3 py-1.5 text-left hover:bg-[var(--lw-menu-hover)] flex items-center justify-between"
							>
								<span>Format Document</span>
								<span class="text-[10px] text-[var(--lw-muted)]">Shift+Alt+F</span>
							</button>
						</Show>
						<Show when={isCppSourceOrHeader(props.filePath) && (props.onRunCppFile || props.onDebugCppFile)}>
							<div class="my-1 border-t border-[var(--lw-border)]/60" />
							<Show when={props.onRunCppFile}>
								<button
									type="button"
									onClick={() => {
										props.onRunCppFile?.(props.filePath);
										setEditorCtxMenu(null);
									}}
									class="w-full px-3 py-1.5 text-left hover:bg-[var(--lw-menu-hover)] text-[var(--lw-amber)]"
								>
									Run C/C++ File (Dragon Kiln)
								</button>
							</Show>
							<Show when={props.onDebugCppFile}>
								<button
									type="button"
									onClick={() => {
										props.onDebugCppFile?.(props.filePath);
										setEditorCtxMenu(null);
									}}
									class="w-full px-3 py-1.5 text-left hover:bg-[var(--lw-menu-hover)] text-rose-400"
								>
									Debug C/C++ File (GDB/MI)
								</button>
							</Show>
						</Show>
						<Show when={isMarkdownFile(props.filePath) && props.onOpenMarkdownPreview}>
							<div class="my-1 border-t border-[var(--lw-border)]/60" />
							<button
								type="button"
								onClick={() => {
									props.onOpenMarkdownPreview?.(props.filePath);
									setEditorCtxMenu(null);
								}}
								class="w-full px-3 py-1.5 text-left hover:bg-[var(--lw-menu-hover)] text-[var(--lw-jade)]"
							>
								Render Markdown Side-by-Side
							</button>
						</Show>
					</div>
				)}
			</Show>
		</div>
	);
}
