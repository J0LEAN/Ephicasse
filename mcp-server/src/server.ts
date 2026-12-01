import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerBoardTools } from "./tools/board.js";
import { registerDashboardTools } from "./tools/dashboard.js";
import { registerFileTools } from "./tools/files.js";
import { registerNotesTools } from "./tools/notes.js";
import { registerProjectTools } from "./tools/projects.js";
import { registerSessionTools } from "./tools/sessions.js";
import { registerPostTools } from "./tools/posts.js";

const INSTRUCTIONS = `Ephicasse is the user's project manager. Each project is a tile with quick links (website, project mailbox, Facebook, Play Store...) and tabs: boards of Trello-like cards (columns À faire / En cours / Terminé), dashboards (widgets that chart named metrics such as site visitors or ad revenue), a Files tab (a real folder on the user's Windows PC: Documents/Ephicasse/<project>; files you send land in its 'Claude' subfolder), notes and a 'Claude' tab listing the conversations about the project.
- Start with ephicasse_list_projects or ephicasse_get_project to see what exists; refer to projects by name or id.
- When you create something for a project (video, image, HTML page, document), send it to the project: small text files with ephicasse_save_file; videos, images and any binary or large file with ephicasse_prepare_upload, then run the curl command it returns (never paste base64 of big files). The user's Ephicasse desktop app then moves it into the project folder on their PC.
- To build a dashboard: push data with ephicasse_add_metric_points, then add widgets with ephicasse_add_dashboard_widget.
- To plan social media posts, use ephicasse_schedule_post (the user publishes them; Ephicasse reminds them).
- If you know the URL of the current conversation, save it with ephicasse_save_session when you work on a project.
- Never ask the user to paste passwords or secrets into the chat.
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
