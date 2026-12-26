# Connecting Claude (MCP)

People can ask Claude about their Driftline projects. Claude talks to Driftline over MCP, the
language in which AI apps use a service. The address is `<your Driftline address>/api/mcp`.

## How someone connects

1. In Claude: Settings, Connectors, **Add custom connector**, paste the address.
2. Claude sends them to Driftline. They log in (or sign up) and choose **Allow**.
3. Claude gets a token. It sends it with every question instead of a password.

The steps and the address are also in the app: user menu, **Connect Claude**.

## Rules

- **The login library does it.** OAuth 2.1 with PKCE comes from `@better-auth/oauth-provider`
  (`api/src/mcp/login.ts`). We write no crypto. Only hashes of the tokens are saved.
- **No limit.** Every **Allow** is a connection of its own, also two Claude accounts with the
  same registration. Each one is listed in **Connect Claude** and can be disconnected alone.
  Disconnecting deletes its tokens, so it stops at once (`api/src/modules/connections`).
- **A new password disconnects all apps**, as it logs out all browsers.
- **Logging out in the browser does not.** The connection lives on until it is disconnected.
- **The role counts, as it is now.** Every tool calls the same functions as the website, with
  the id of the person (`api/src/mcp/server.ts`). A member gets "Your role does not allow
  this" for the history. Someone who is removed from a workspace no longer sees it.
- **The AI changes nothing.** The only tool that writes, `suggest_delay`, makes a pending card
  that says it came from that person through that app. A person approves it on the
  Suggestions page. It does not use the Groq requests and works also when the workspace's AI
  is off, because nothing is sent to Groq.

## Tools

`list_workspaces`, `list_projects`, `read_project`, `read_task`, `search`, `list_documents`,
`read_document`, `read_week`, `read_history`, `suggest_delay`.

## Known gaps

- Apps register themselves and choose their own name. The **Allow** page therefore also shows
  the address the app sends people back to.
- Registrations that were never used are not cleaned up.
- Text in tasks or comments could try to steer Claude. The worst it can do is make a card,
  because nothing changes without a person.
