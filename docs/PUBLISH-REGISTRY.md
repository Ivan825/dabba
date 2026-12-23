# Listing dabba in the official MCP Registry

**Published 23 Dec 2026:** `io.github.Ivan825/dabba` version 1.0.0, status active
([check](https://registry.modelcontextprotocol.io/v0.1/servers?search=dabba)). The mixed-case name was accepted as is.

`server.json` (repo root) describes dabba for the [MCP Registry](https://registry.modelcontextprotocol.io): a remote-only server at `https://dabba-lake.vercel.app/mcp` over Streamable HTTP. No headers are declared: assistants find the OAuth sign-in through the server's discovery endpoints, and a token can still be added by hand.

Publishing is done by the repo owner, signed in to GitHub (the name `io.github.Ivan825/dabba` is tied to that account):

```bash
brew install mcp-publisher        # or the curl install in the registry quickstart
mcp-publisher validate            # checks server.json against the schema
mcp-publisher login github        # opens GitHub in the browser
mcp-publisher publish
curl "https://registry.modelcontextprotocol.io/v0.1/servers?search=dabba"   # confirm it's listed
```

Notes:
- The registry limits `description` to 100 characters (a test checks this).
- If `publish` says the namespace doesn't match your account, change `name` to the exact form it asks for (for example lower case `io.github.ivan825/dabba`) and run it again.
- A published version is public. To change the listing, bump `version` and publish again.
- Once listed, directories that read the registry (such as Glama) can pick it up, and VS Code can install it by name.
