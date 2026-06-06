# stubllm

Deterministic HTTP stub for LLM prompt tests. It reads canned fixtures and returns the matching response, so local tests do not need a model or network.

## Quick start

```sh
npm start -- --port 8787 --fixtures fixtures.json
```

```sh
curl -s http://127.0.0.1:8787/v1/complete \
  -H 'content-type: application/json' \
  -d '{"prompt":"summarize sqlite backup steps"}'
```

## Fixture file

```json
{
  "fixtures": [
    {
      "id": "backup-basic",
      "match": { "prompt": "summarize sqlite backup steps" },
      "response": { "text": "Use VACUUM INTO for a consistent copy." }
    }
  ]
}
```

`match.prompt` is exact after trimming. `match.contains` matches a substring. The first matching fixture wins.

## Flags

| Flag | Default | Description |
| --- | --- | --- |
| `--port` | `8787` | TCP port to bind. Use `0` for an ephemeral port. |
| `--host` | `127.0.0.1` | Interface to bind. |
| `--fixtures` | `fixtures.json` | Path to the fixture JSON file. |
| `--delay` | `0` | Fixed delay in milliseconds before each reply. |
| `--help` | | Print usage and exit. |

## Endpoints

- `GET /health` returns `{"ok":true}`.
- `POST /v1/complete` accepts `{"prompt":"..."}` and returns the matched fixture response.
- Unknown prompts return HTTP 404 with `{"error":"no_fixture"}`.
- Malformed JSON returns HTTP 400 with `{"error":"bad_json"}`.

## Response shape

```json
{"id":"backup-basic","text":"Use VACUUM INTO for a consistent copy.","matched":true}
```

## Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Server stopped cleanly. |
| `2` | Invalid arguments or fixture file. |
| `1` | Unexpected startup error. |

## Tests

```sh
npm test
```

The suite starts the server on an ephemeral port and checks exact, contains, and missing fixture paths.
