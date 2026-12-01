import type {
	ConflictResolutionStrategy,
	ExtensionConflictContender,
	ExtensionConflictRecord,
	ExtensionResolutionSummary,
	LongwangExtensionRecord,
	ResolvedCommandEntry,
	ResolvedGrammarBinding,
	ResolvedLanguageEntry,
	ResolvedSnippetEntry,
	ResolvedUiSlotEntry,
} from "../shared/extensionTypes";

function computeEffectivePriority(
	ext: LongwangExtensionRecord,
	strategy: ConflictResolutionStrategy,
): number {
	let strategyBonus = 0;
	if (strategy === "user-first") {
		strategyBonus =
			ext.kind === "lwext-pack" ? 300 : ext.kind === "native-dll" ? 200 : 100;
	} else if (strategy === "native-first") {
		strategyBonus =
			ext.kind === "native-dll" ? 300 : ext.kind === "lwext-pack" ? 200 : 100;
	} else {
		strategyBonus =
			ext.kind === "builtin" ? 300 : ext.kind === "native-dll" ? 200 : 100;
	}
	return strategyBonus * 1000 + (ext.priority ?? 100);
}

interface Candidate<T> {
	ext: LongwangExtensionRecord;
	payload: T;
	effectivePriority: number;
}

function resolvePool<T>(
	pool: Map<string, Candidate<T>[]>,
	resourceType: ExtensionConflictRecord["resourceType"],
	strategy: ConflictResolutionStrategy,
	userPins: Record<string, string>,
	conflicts: ExtensionConflictRecord[],
): Map<string, Candidate<T>> {
	const winners = new Map<string, Candidate<T>>();

	for (const [resourceName, list] of pool.entries()) {
		const sorted = [...list].sort((a, b) => {
			if (b.effectivePriority !== a.effectivePriority) {
				return b.effectivePriority - a.effectivePriority;
			}
			return a.ext.id.localeCompare(b.ext.id);
		});

		const conflictKey = `${resourceType}:${resourceName}`;
		const pinnedId = userPins[conflictKey];
		const pinnedCandidate = pinnedId
			? sorted.find((c) => c.ext.id === pinnedId)
			: undefined;

		const winner = pinnedCandidate ?? sorted[0];
		winners.set(resourceName, winner);

		if (sorted.length > 1) {
			const contenders: ExtensionConflictContender[] = sorted.map((c) => ({
				extensionId: c.ext.id,
				extensionName: c.ext.name,
				kind: c.ext.kind,
				effectivePriority: c.effectivePriority,
			}));
			conflicts.push({
				key: conflictKey,
				resourceType,
				resourceName,
				contenders,
				winnerId: winner.ext.id,
				resolutionMode: pinnedCandidate ? "user-pin" : "strategy",
				reason: pinnedCandidate
					? `Pinned by user override to ${winner.ext.id}`
					: `Resolved by '${strategy}' strategy (${winner.ext.kind}, priority ${winner.effectivePriority})`,
			});
		}
	}

	return winners;
}

export function resolveExtensions(
	extensions: LongwangExtensionRecord[],
	strategy: ConflictResolutionStrategy,
	userPins: Record<string, string>,
): ExtensionResolutionSummary {
	const active = extensions.filter(
		(e) =>
			e.enabled &&
			e.status === "active" &&
			(e.license ? e.license.entitled : true),
	);

	const capPool = new Map<string, Candidate<string>[]>();
	const cmdPool = new Map<string, Candidate<ResolvedCommandEntry>[]>();
	const snipPool = new Map<string, Candidate<ResolvedSnippetEntry>[]>();
	const keyPool = new Map<string, Candidate<string>[]>();
	const langPool = new Map<string, Candidate<ResolvedLanguageEntry>[]>();
	const grammarPool = new Map<string, Candidate<ResolvedGrammarBinding>[]>();
	const uiPool = new Map<string, Candidate<ResolvedUiSlotEntry>[]>();

	for (const ext of active) {
		const effectivePriority = computeEffectivePriority(ext, strategy);

		for (const cap of ext.provides) {
			const arr = capPool.get(cap) ?? [];
			arr.push({ ext, payload: ext.id, effectivePriority });
			capPool.set(cap, arr);
		}

		for (const cmd of ext.contributions?.commands ?? []) {
			const arr = cmdPool.get(cmd.id) ?? [];
			arr.push({
				ext,
				payload: { ...cmd, extensionId: ext.id },
				effectivePriority,
			});
			cmdPool.set(cmd.id, arr);
		}

		for (const snip of ext.contributions?.snippets ?? []) {
			for (const lang of snip.languages) {
				const key = `${lang}:${snip.label}`;
				const arr = snipPool.get(key) ?? [];
				arr.push({
					ext,
					payload: { ...snip, languages: [lang], extensionId: ext.id },
					effectivePriority,
				});
				snipPool.set(key, arr);
			}
		}

		for (const kb of ext.contributions?.keybindings ?? []) {
			const normKey = kb.key.toLowerCase();
			const arr = keyPool.get(normKey) ?? [];
			arr.push({ ext, payload: kb.commandId, effectivePriority });
			keyPool.set(normKey, arr);
		}

		for (const lang of ext.contributions?.languages ?? []) {
			const lArr = langPool.get(lang.id) ?? [];
			lArr.push({
				ext,
				payload: { ...lang, extensionId: ext.id },
				effectivePriority,
			});
			langPool.set(lang.id, lArr);

			for (const fileExt of lang.fileExtensions) {
				const normExt = fileExt.toLowerCase().replace(/^\./, "");
				const gArr = grammarPool.get(normExt) ?? [];
				gArr.push({
					ext,
					payload: {
						fileExt: normExt,
						grammarId: lang.grammarId,
						languageId: lang.id,
						label: lang.name,
						extensionId: ext.id,
					},
					effectivePriority,
				});
				grammarPool.set(normExt, gArr);
			}
		}

		for (const slot of ext.contributions?.uiSlots ?? []) {
			const arr = uiPool.get(slot.id) ?? [];
			arr.push({
				ext,
				payload: { ...slot, extensionId: ext.id },
				effectivePriority,
			});
			uiPool.set(slot.id, arr);
		}
	}

	const conflicts: ExtensionConflictRecord[] = [];
	const capWinners = resolvePool(capPool, "capability", strategy, userPins, conflicts);
	const cmdWinners = resolvePool(cmdPool, "command", strategy, userPins, conflicts);
	const snipWinners = resolvePool(snipPool, "snippet", strategy, userPins, conflicts);
	resolvePool(keyPool, "keybinding", strategy, userPins, conflicts);
	const langWinners = resolvePool(langPool, "language", strategy, userPins, conflicts);
	const grammarWinners = resolvePool(grammarPool, "grammar", strategy, userPins, conflicts);
	const uiWinners = resolvePool(uiPool, "ui-slot", strategy, userPins, conflicts);

	const resolvedCapabilities: Record<string, string> = {};
	for (const [cap, winner] of capWinners.entries()) {
		resolvedCapabilities[cap] = winner.payload;
	}

	const resolvedGrammars: Record<string, ResolvedGrammarBinding> = {};
	for (const [extName, winner] of grammarWinners.entries()) {
		resolvedGrammars[extName] = winner.payload;
	}

	return {
		strategy,
		resolvedCapabilities,
		resolvedCommands: [...cmdWinners.values()].map((v) => v.payload),
		resolvedSnippets: [...snipWinners.values()].map((v) => v.payload),
		resolvedLanguages: [...langWinners.values()].map((v) => v.payload),
		resolvedUiSlots: [...uiWinners.values()].map((v) => v.payload),
		resolvedGrammars,
		conflicts,
	};
}
