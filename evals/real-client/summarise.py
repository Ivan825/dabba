import json,sys
for f in sys.argv[1:]:
    print("=====",f)
    for line in open(f):
        e=json.loads(line)
        if e.get("type")=="assistant":
            for b in e["message"]["content"]:
                if b["type"]=="text": print("CLAUDE:", b["text"][:700])
                if b["type"]=="tool_use": print("TOOL →", b["name"].replace("mcp__twiggy__",""), json.dumps(b["input"])[:200])
        if e.get("type")=="user":
            for b in e["message"]["content"] if isinstance(e["message"]["content"],list) else []:
                if b.get("type")=="tool_result":
                    c=b["content"]; t=(c[0].get("text") or json.dumps(c[0])[:200]) if isinstance(c,list) and c else str(c)
                    print("   ←", ("ERROR " if b.get("is_error") else "")+t[:220].replace("\n"," "))
        if e.get("type")=="result": print("RESULT:", e.get("subtype"), "cost", e.get("total_cost_usd"), "model?", e.get("modelUsage") and list(e["modelUsage"].keys()))
