import type {
	ConflictResolutionStrategy,
	ExtensionConflictContender,
	ExtensionConflictRecord,
	ExtensionResolutionSummary,
	LongwangExtensionRecord,
	ResolvedCommandEntry,
	ResolvedSnippetEntry,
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
	const active = extensions.filter((e) => e.enabled && e.status === "active");

	const capPool = new Map<string, Candidate<string>[]>();
	const cmdPool = new Map<string, Candidate<ResolvedCommandEntry>[]>();
	const snipPool = new Map<string, Candidate<ResolvedSnippetEntry>[]>();
	const keyPool = new Map<string, Candidate<string>[]>();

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
	}

	const conflicts: ExtensionConflictRecord[] = [];
	const capWinners = resolvePool(capPool, "capability", strategy, userPins, conflicts);
	const cmdWinners = resolvePool(cmdPool, "command", strategy, userPins, conflicts);
	const snipWinners = resolvePool(snipPool, "snippet", strategy, userPins, conflicts);
	resolvePool(keyPool, "keybinding", strategy, userPins, conflicts);

	const resolvedCapabilities: Record<string, string> = {};
	for (const [cap, winner] of capWinners.entries()) {
		resolvedCapabilities[cap] = winner.payload;
	}

	return {
		strategy,
		resolvedCapabilities,
		resolvedCommands: [...cmdWinners.values()].map((v) => v.payload),
		resolvedSnippets: [...snipWinners.values()].map((v) => v.payload),
		conflicts,
	};
}
