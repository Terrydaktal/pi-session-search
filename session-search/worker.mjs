import { parentPort, workerData } from "node:worker_threads";
import { readdirSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { TranscriptIndex } from "./transcript-index.mjs";

// All SQLite work and JSONL parsing stay outside Pi's UI/agent event loop.
let index;
parentPort.on("message", ({ id, params, sessionFile, leafId, cancelled }) => {
  const checkCancelled = () => {
    if (Atomics.load(cancelled, 0)) throw new Error("Transcript search cancelled");
  };
  try {
    checkCancelled();
    const sourceRoot = resolve(workerData.sourceRoot);
    const current = resolve(sessionFile);
    if (dirname(current) !== sourceRoot) throw new Error("session is outside the transcript search directory");
    index ??= new TranscriptIndex({ databasePath: workerData.databasePath, sourceRoot });
    const selected = params.session_file ? resolve(sourceRoot, params.session_file) : current;
    if (dirname(selected) !== sourceRoot || !basename(selected).endsWith(".jsonl")) {
      throw new Error("session_file must name a JSONL session in the current session directory");
    }
    const project = params.scope === "project" && !params.session_file && !params.around_entry_id;
    const files = project ? readdirSync(sourceRoot, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith(".jsonl"))
      .map((entry) => join(sourceRoot, entry.name)) : [selected];
    parentPort.postMessage({ id, event: "progress", phase: "index", files: files.length });
    const started = performance.now();
    const refreshOptions = { skipInvalid: project, checkCancelled };
    let refresh = index.sync(files, refreshOptions);
    const refreshed = performance.now();
    parentPort.postMessage({ id, event: "progress", phase: "search" });
    const window = params.window ?? (params.entry_offset === undefined ? 2 : 0);
    const query = {
      query: params.query, mode: params.mode ?? "words",
      limit: params.limit ?? (params.around_entry_id ? 2 * window + 1 : 3),
      sessionFile: project ? undefined : selected,
      leafId: !project && selected === current ? leafId : undefined,
      includeBranches: params.include_branches === true, roles: params.roles,
      // Keep exact continuation pages, including non-ASCII text, below the
      // rendered tool's 24 KiB transport limit.
      maxChars: Math.min(params.max_chars ?? 6000, params.around_entry_id ? 6000 : 16000),
      aroundEntryId: params.around_entry_id, entryOffset: params.entry_offset, window,
    };
    let result = index.search(query, checkCancelled);
    // A writer may replace a source between refresh and hydration. Refresh once
    // rather than return a stale excerpt; further changes remain explicit.
    if (result.stale > 0) {
      const retry = index.sync(files, refreshOptions);
      refresh = { ...retry, files: refresh.files + retry.files, indexedEntries: refresh.indexedEntries + retry.indexedEntries,
        parsedEntries: refresh.parsedEntries + retry.parsedEntries, removedFiles: refresh.removedFiles + retry.removedFiles };
      result = index.search(query, checkCancelled);
    }
    checkCancelled();
    parentPort.postMessage({ id, result: { ...result, refresh, anchorEntryId: params.around_entry_id,
      timings: { refreshMs: refreshed - started, searchMs: performance.now() - refreshed } } });
  } catch (error) {
    parentPort.postMessage({ id, error: { name: error.name, message: error.message } });
  }
});
