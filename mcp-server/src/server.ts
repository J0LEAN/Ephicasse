import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerBoardTools } from "./tools/board.js";
import { registerDashboardTools } from "./tools/dashboard.js";
import { registerFileTools } from "./tools/files.js";
import { registerNotesTools } from "./tools/notes.js";
import { registerProjectTools } from "./tools/projects.js";
import { registerSessionTools } from "./tools/sessions.js";
import { registerPostTools } from "./tools/posts.js";

const INSTRUCTIONS = `Ephicasse is the user's project manager. Each project is a tile with quick links (website, project mailbox, Facebook, Play Store...) and tabs: boards of Trello-like cards (columns À faire / En cours / Terminé), dashboards (widgets that chart named metrics such as site visitors or ad revenue), a Files tab (images, videos, artifacts), notes, a 'Claude' tab listing the conversations about the project, and a password vault.
- Start with ephicasse_list_projects or ephicasse_get_project to see what exists; refer to projects by name or id.
- When you create an artifact for a project (HTML page, SVG, document, image), save it with ephicasse_save_file so the user finds it in the project's Files tab.
- To build a dashboard: push data with ephicasse_add_metric_points, then add widgets with ephicasse_add_dashboard_widget.
- To plan social media posts, use ephicasse_schedule_post (the user publishes them; Ephicasse reminds them).
- If you know the URL of the current conversation, save it with ephicasse_save_session when you work on a project.
- The password vault is end-to-end encrypted in the user's browser: you cannot read or write passwords, and must never ask the user to paste secrets into the chat.
- The user's interface is in French: write card titles, notes and labels in French unless told otherwise.`;

/** Builds the Ephicasse MCP server. `remote: true` drops tools that read the local disk. */
export function createEphicasseServer(opts: { remote?: boolean } = {}): McpServer {
  const server = new McpServer({ name: "ephicasse", version: "0.2.0" }, { instructions: INSTRUCTIONS });
  registerProjectTools(server);
  registerBoardTools(server);
  registerDashboardTools(server);
  registerNotesTools(server);
  registerFileTools(server, { localFiles: !opts.remote });
  registerSessionTools(server);
  registerPostTools(server);
  return server;
}
