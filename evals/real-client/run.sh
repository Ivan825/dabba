#!/bin/zsh
# Drive Claude Code (headless) against the live Twiggy MCP server as a fresh test user.
# Usage: evals/real-client/run.sh <profile-json> <prompt1> [prompt2]  (run from an empty folder)
# Writes turn1.jsonl / turn2.jsonl (stream-json); summarise with summarise.py. The token is fetched
# from POST /api/eval/token and the MCP config file is deleted afterwards.
B=https://dabba-lake.vercel.app
TOK=$(curl -s -X POST $B/api/eval/token -H 'content-type: application/json' -d "$1" | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')
cat > mcp.json <<JSON
{"mcpServers":{"twiggy":{"type":"http","url":"$B/mcp","headers":{"Authorization":"Bearer $TOK"}}}}
JSON
claude -p "$2" --mcp-config mcp.json --strict-mcp-config --allowedTools "mcp__twiggy__*" --output-format stream-json --verbose > turn1.jsonl 2>turn1.err
SID=$(python3 -c 'import json;[print(json.loads(l).get("session_id","")) for l in open("turn1.jsonl") if "session_id" in l][:1]' | head -1)
if [ -n "$3" ]; then
  claude -p "$3" --resume "$SID" --mcp-config mcp.json --strict-mcp-config --allowedTools "mcp__twiggy__*" --output-format stream-json --verbose > turn2.jsonl 2>turn2.err
fi
rm -f mcp.json
