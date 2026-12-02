# pi-session-search

Pi extension for searching local session history, including messages removed
from the current model context by compaction. It uses a private, derived
SQLite FTS5 index; the original Pi JSONL transcripts remain authoritative.
It does not load a browser or call a model.

## Install and Use

Use Node with the built-in `node:sqlite` module. Load the repo with `pi -e
./session-search/index.mjs`, or link the checkout into Pi's extensions
directory:

```sh
mkdir -p "${PI_CODING_AGENT_DIR:-$HOME/.pi/agent}/extensions"
ln -s "$PWD" "${PI_CODING_AGENT_DIR:-$HOME/.pi/agent}/extensions/pi-session-search"
```

The `pi_session_search` tool accepts a query, optional scope, and output
limits. It defaults to the current session branch and returns bounded excerpts
with entry IDs. The worker refreshes the index before querying, and the
renderer verifies returned text against the original JSONL. Use
`npm test` for the synthetic regression suite.

## Project Structure

```text
session-search/
  index.mjs              Pi tool schema, client, and result rendering
  worker.mjs             Worker-thread refresh and search
  transcript-index.mjs  Private SQLite index and source verification
test/                    Search, index, and installed Pi SDK tests
docs/                    Tool guide and history provenance
```

See [the tool guide](docs/SESSION_SEARCH.md) for inputs, outputs, and storage
overrides. The default state path remains compatible with existing indexes.
