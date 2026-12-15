import { FileCode2, Play, Sparkles, Waypoints } from "lucide-solid";
import { For, Show, createEffect, createMemo, createSignal, onCleanup } from "solid-js";

export interface DiagramShaderStudioPanelProps {
	activeFile: string | null;
	activeText: string;
	onToast: (msg: string) => void;
}

const DEFAULT_FRAGMENT_SHADER = `precision mediump float;
uniform vec2 u_resolution;
uniform float u_time;

void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution.xy;
  vec3 col = 0.5 + 0.5 * cos(u_time + uv.xyx + vec3(0.0, 2.0, 4.0));
  gl_FragColor = vec4(col, 1.0);
}`;

export default function DiagramShaderStudioPanel(props: DiagramShaderStudioPanelProps) {
	const [mode, setMode] = createSignal<"openapi" | "diagram" | "shader">("shader");
	const [shaderSource, setShaderSource] = createSignal(DEFAULT_FRAGMENT_SHADER);
	const [shaderError, setShaderError] = createSignal("");
	const [speed, setSpeed] = createSignal(1.0);
	const [running, setRunning] = createSignal(true);
	let canvasEl!: HTMLCanvasElement;
	let rafId = 0;

	const openApiEndpoints = createMemo(() => {
		try {
			const parsed = JSON.parse(props.activeText || "{}");
			if (!parsed?.paths || typeof parsed.paths !== "object") return [];
			const list: Array<{ method: string; path: string; summary: string }> = [];
			for (const [p, methods] of Object.entries<any>(parsed.paths)) {
				for (const [m, info] of Object.entries<any>(methods ?? {})) {
					list.push({
						method: m.toUpperCase(),
						path: p,
						summary: String(info?.summary ?? info?.operationId ?? ""),
					});
				}
			}
			return list;
		} catch {
			return [];
		}
	});

	const diagramNodes = createMemo(() => {
		const lines = (props.activeText || "").split(/\r?\n/);
		const edges: Array<{ from: string; to: string; label?: string }> = [];
		for (const ln of lines) {
			const m = /^\s*([A-Za-z0-9_]+)\s*-+>\s*(?:\|([^|]+)\|)?\s*([A-Za-z0-9_]+)/.exec(ln);
			if (m) edges.push({ from: m[1], to: m[3], label: m[2]?.trim() });
		}
		return edges;
	});

	createEffect(() => {
		if (mode() !== "shader" || !canvasEl) return;
		const gl = canvasEl.getContext("webgl");
		if (!gl) {
			setShaderError("WebGL context unavailable in this webview.");
			return;
		}

		const compile = (type: number, src: string) => {
			const s = gl.createShader(type)!;
			gl.shaderSource(s, src);
			gl.compileShader(s);
			if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
				const err = gl.getShaderInfoLog(s) || "Shader compile error";
				gl.deleteShader(s);
				throw new Error(err);
			}
			return s;
		};

		let prog: WebGLProgram | null = null;
		try {
			const vs = compile(
				gl.VERTEX_SHADER,
				`attribute vec2 a_pos; void main(){ gl_Position = vec4(a_pos, 0.0, 1.0); }`,
			);
			const fs = compile(gl.FRAGMENT_SHADER, shaderSource());
			prog = gl.createProgram()!;
			gl.attachShader(prog, vs);
			gl.attachShader(prog, fs);
			gl.linkProgram(prog);
			if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
				throw new Error(gl.getProgramInfoLog(prog) || "Program link error");
			}
			setShaderError("");
		} catch (err) {
			setShaderError(err instanceof Error ? err.message : String(err));
			return;
		}

		const buf = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, buf);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
		const locPos = gl.getAttribLocation(prog, "a_pos");
		gl.enableVertexAttribArray(locPos);
		gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, 0, 0);

		const uRes = gl.getUniformLocation(prog, "u_resolution");
		const uTime = gl.getUniformLocation(prog, "u_time");
		const start = performance.now();

		const render = () => {
			if (!prog) return;
			gl.useProgram(prog);
			gl.viewport(0, 0, canvasEl.width, canvasEl.height);
			if (uRes) gl.uniform2f(uRes, canvasEl.width, canvasEl.height);
			if (uTime) gl.uniform1f(uTime, ((performance.now() - start) / 1000) * speed());
			gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
			if (running()) rafId = requestAnimationFrame(render);
		};
		rafId = requestAnimationFrame(render);
		onCleanup(() => cancelAnimationFrame(rafId));
	});

	return (
		<div class="flex flex-col h-full min-h-0">
			<div class="px-3 py-2 border-b border-[var(--lw-border)] flex items-center justify-between gap-2 shrink-0">
				<div class="flex items-center gap-1.5">
					<Sparkles class="w-4 h-4 text-[var(--lw-jade)]" />
					<span class="text-xs font-semibold">Diagrams, OpenAPI &amp; GLSL</span>
				</div>
			</div>

			<div class="px-2 py-1.5 border-b border-[var(--lw-border)]/70 flex gap-1 text-[10px] shrink-0">
				<For
					each={[
						["shader", "GLSL Shader"],
						["openapi", "OpenAPI Spec"],
						["diagram", "Mermaid Edges"],
					] as const}
				>
					{([id, label]) => (
						<button
							type="button"
							onClick={() => setMode(id)}
							class={`px-2 py-0.5 rounded border ${
								mode() === id
									? "border-[var(--lw-jade)] bg-[var(--lw-jade)]/15 text-[var(--lw-jade)] font-semibold"
									: "border-[var(--lw-border)] text-[var(--lw-muted)]"
							}`}
						>
							{label}
						</button>
					)}
				</For>
			</div>

			<div class="flex-1 overflow-y-auto lw-scroll p-2.5 space-y-2.5 text-xs">
				<Show when={mode() === "shader"}>
					<div class="space-y-2">
						<canvas ref={canvasEl} width={320} height={180} class="w-full rounded border border-[var(--lw-border)] bg-black" />
						<div class="flex items-center justify-between gap-2 text-[10.5px]">
							<label class="flex items-center gap-1.5 flex-1">
								<span>u_time ×{speed().toFixed(1)}</span>
								<input
									type="range"
									min="0"
									max="3"
									step="0.1"
									value={speed()}
									onInput={(e) => setSpeed(Number(e.currentTarget.value))}
									class="flex-1"
								/>
							</label>
							<button type="button" onClick={() => setRunning((v) => !v)} class="px-2 py-0.5 rounded lw-btn-theme flex items-center gap-1">
								<Play class="w-3 h-3" />
								{running() ? "Pause" : "Run"}
							</button>
						</div>
						<Show when={shaderError()}>
							<pre class="p-2 rounded bg-rose-950/35 border border-rose-500/50 text-rose-300 text-[10px] font-mono-code whitespace-pre-wrap">
								{shaderError()}
							</pre>
						</Show>
						<textarea
							rows={8}
							value={shaderSource()}
							onInput={(e) => setShaderSource(e.currentTarget.value)}
							spellcheck={false}
							class="w-full p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[10.5px]"
						/>
						<Show when={props.activeFile && /\.(glsl|frag|fs)$/i.test(props.activeFile)}>
							<button
								type="button"
								onClick={() => setShaderSource(props.activeText)}
								class="w-full py-1 px-2 rounded lw-btn-amber text-[11px]"
							>
								Load Shader from Active Editor Buffer
							</button>
						</Show>
					</div>
				</Show>

				<Show when={mode() === "openapi"}>
					<div class="space-y-1.5">
						<div class="text-[10.5px] text-[var(--lw-muted)]">
							Inspecting active buffer: {props.activeFile ? props.activeFile.split(/[/\\]/).pop() : "none"}
						</div>
						<Show
							when={openApiEndpoints().length > 0}
							fallback={
								<div class="text-[11px] text-[var(--lw-muted)]">
									Open an OpenAPI / Swagger JSON file (`paths`) to explore endpoints interactively.
								</div>
							}
						>
							<For each={openApiEndpoints()}>
								{(ep) => (
									<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-0.5 font-mono-code">
										<div class="flex items-center gap-1.5">
											<span class="text-[var(--lw-amber)] font-bold">{ep.method}</span>
											<span class="text-[var(--lw-jade)] truncate">{ep.path}</span>
										</div>
										<Show when={ep.summary}>
											<div class="text-[10px] text-[var(--lw-muted)] font-sans">{ep.summary}</div>
										</Show>
									</div>
								)}
							</For>
						</Show>
					</div>
				</Show>

				<Show when={mode() === "diagram"}>
					<div class="space-y-1.5">
						<div class="flex items-center gap-1.5 text-[11px] text-[var(--lw-muted)]">
							<Waypoints class="w-3.5 h-3.5 text-[var(--lw-amber)]" />
							<span>Flowchart / Graph Edges in Active File ({diagramNodes().length})</span>
						</div>
						<Show
							when={diagramNodes().length > 0}
							fallback={
								<div class="text-[11px] text-[var(--lw-muted)]">
									Open a `.mmd` or Markdown file with Mermaid arrows (`A --&gt; B`) to inspect flow edges.
								</div>
							}
						>
							<For each={diagramNodes()}>
								{(edge) => (
									<div class="px-2 py-1 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-void)] font-mono-code text-[11px] flex items-center gap-1.5">
										<FileCode2 class="w-3 h-3 text-[var(--lw-jade)]" />
										<span>{edge.from}</span>
										<span class="text-[var(--lw-amber)]">→ {edge.label ? `[${edge.label}] → ` : ""}</span>
										<span>{edge.to}</span>
									</div>
								)}
							</For>
						</Show>
					</div>
				</Show>
			</div>
		</div>
	);
}
