import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { q, UserError } from "../context.js";
import { isValidDate, matchOne, listColumns, nextPosition, resolveColumn, resolveProject, resolveTab } from "../helpers.js";
import { dateString, defineTool, projectRef } from "../tool.js";
import type { CardRow, ColumnRow } from "../types.js";

function cardOut(c: CardRow, columnTitle?: string) {
  return {
    id: c.id,
    title: c.title,
    description: c.description,
    labels: c.labels,
    due_date: c.due_date,
    column_id: c.column_id,
    column: columnTitle,
    tab_id: c.tab_id,
    created_by: c.created_by,
  };
}

function checkDate(d: string | null | undefined) {
  if (d && !isValidDate(d)) throw new UserError(`Date invalide : ${d} (format attendu YYYY-MM-DD).`);
}

async function getCard(sb: import("@supabase/supabase-js").SupabaseClient, id: string): Promise<CardRow> {
  const rows = await q<CardRow[]>(sb.from("board_cards").select("*").eq("id", id));
  if (!rows.length) throw new UserError(`Aucune carte avec l'id ${id}.`);
  return rows[0];
}

export function registerBoardTools(server: McpServer): void {
  defineTool(
    server,
    "ephicasse_create_card",
    {
      title: "Create board card",
      description:
        "Create a Trello-like card on a project's board. Defaults to the first board tab and its first column ('À faire'). If the project has no board yet, one is created with columns À faire / En cours / Terminé. The card is marked as created by Claude.",
      inputSchema: {
        project: projectRef,
        title: z.string().min(1),
        description: z.string().optional().describe("Card details (plain text / markdown)"),
        labels: z.array(z.string().min(1)).optional().describe("Short tags, e.g. ['urgent', 'design']"),
        due_date: dateString.optional(),
        column: z.string().optional().describe("Column title or id (default: first column)"),
        board: z.string().optional().describe("Board tab title or id (default: first board)"),
      },
    },
    async ({ project, title, description, labels, due_date, column, board }, ctx) => {
      checkDate(due_date);
      const p = await resolveProject(ctx, project);
      const { tab, created } = await resolveTab(ctx, p.id, "board", board, true);
      const col = await resolveColumn(ctx, tab.id, column);
      const position = await nextPosition(ctx, "board_cards", { column_id: col.id });
      const card = await q<CardRow>(
        ctx.sb
          .from("board_cards")
          .insert({
            project_id: p.id,
            tab_id: tab.id,
            column_id: col.id,
            title: title.trim(),
            description: description ?? "",
            labels: labels ?? [],
            due_date: due_date ?? null,
            position,
            created_by: "claude",
          })
          .select()
          .single(),
      );
      return {
        message: `Carte « ${card.title} » ajoutée dans « ${col.title} » (${tab.title}) du projet « ${p.name} ».${
          created ? " Un onglet Tableau a été créé." : ""
        }`,
        card: cardOut(card, col.title),
      };
    },
  );

  defineTool(
    server,
    "ephicasse_update_card",
    {
      title: "Update board card",
      description: "Edit a card's title, description, labels or due date (pass due_date: null to clear it).",
      inputSchema: {
        card_id: z.string().uuid(),
        title: z.string().min(1).optional(),
        description: z.string().optional(),
        labels: z.array(z.string().min(1)).optional(),
        due_date: dateString.nullable().optional(),
      },
    },
    async ({ card_id, ...patch }, ctx) => {
      checkDate(patch.due_date);
      const update = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
      if (!Object.keys(update).length) throw new UserError("Aucune modification fournie.");
      await getCard(ctx.sb, card_id);
      const card = await q<CardRow>(
        ctx.sb.from("board_cards").update(update).eq("id", card_id).select().single(),
      );
      return { message: `Carte « ${card.title} » mise à jour.`, card: cardOut(card) };
    },
  );

  defineTool(
    server,
    "ephicasse_move_card",
    {
      title: "Move board card",
      description:
        "Move a card to another column of the same board (e.g. to 'En cours' or 'Terminé'), optionally at a 0-based index within that column (default: bottom).",
      inputSchema: {
        card_id: z.string().uuid(),
        column: z.string().min(1).describe("Target column title or id"),
        position: z.number().int().min(0).optional().describe("0-based index in the target column"),
      },
    },
    async ({ card_id, column, position }, ctx) => {
      const card = await getCard(ctx.sb, card_id);
      const cols = await listColumns(ctx, card.tab_id);
      const target = matchOne<ColumnRow>(cols, column, (c) => c.title, "colonne");
      const siblings = (
        await q<CardRow[]>(
          ctx.sb.from("board_cards").select("*").eq("column_id", target.id).order("position", { ascending: true }),
        )
      ).filter((c) => c.id !== card.id);
      let newPos: number;
      const idx = position === undefined ? siblings.length : Math.min(position, siblings.length);
      if (!siblings.length) newPos = 0;
      else if (idx === 0) newPos = Number(siblings[0].position) - 1;
      else if (idx >= siblings.length) newPos = Number(siblings[siblings.length - 1].position) + 1;
      else newPos = (Number(siblings[idx - 1].position) + Number(siblings[idx].position)) / 2;
      const moved = await q<CardRow>(
        ctx.sb
          .from("board_cards")
          .update({ column_id: target.id, position: newPos })
          .eq("id", card.id)
          .select()
          .single(),
      );
      return { message: `Carte « ${moved.title} » déplacée dans « ${target.title} ».`, card: cardOut(moved, target.title) };
    },
  );

  defineTool(
    server,
    "ephicasse_delete_card",
    {
      title: "Delete board card",
      description: "Permanently delete a card by id.",
      inputSchema: { card_id: z.string().uuid() },
      annotations: { destructiveHint: true },
    },
    async ({ card_id }, ctx) => {
      const rows = await q<CardRow[]>(ctx.sb.from("board_cards").delete().eq("id", card_id).select());
      if (!rows.length) throw new UserError(`Aucune carte avec l'id ${card_id}.`);
      return { message: `Carte « ${rows[0].title} » supprimée.` };
    },
  );
}
