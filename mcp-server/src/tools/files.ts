import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { BUCKET, MAX_FILE_BYTES, q, UserError, type Ctx } from "../context.js";
import { formatBytes, isTextMime, mimeFromName, resolveProject, sanitizeFileName } from "../helpers.js";
import { defineTool, projectRef } from "../tool.js";
import type { FileRow, ProjectRow } from "../types.js";

const MAX_TEXT_CHARS = 100_000;

function fileOut(f: FileRow) {
  return {
    id: f.id,
    name: f.name,
    mime: f.mime,
    size: f.size,
    size_human: formatBytes(Number(f.size)),
    source: f.source,
    description: f.description,
    created_at: f.created_at,
  };
}

async function storeFile(
  ctx: Ctx,
  project: ProjectRow,
  name: string,
  data: Buffer,
  mime: string | undefined,
  description: string | undefined,
): Promise<FileRow> {
  const cleanName = name.trim();
  if (!cleanName) throw new UserError("Le nom du fichier est vide.");
  if (data.byteLength > MAX_FILE_BYTES) {
    throw new UserError(
      `Fichier trop volumineux (${formatBytes(data.byteLength)}). Limite : ${formatBytes(MAX_FILE_BYTES)} par fichier.`,
    );
  }
  const id = randomUUID();
  const contentType = mime?.trim() || mimeFromName(cleanName);
  const path = `${ctx.userId}/${project.id}/${id}-${sanitizeFileName(cleanName)}`;
  const { error: upErr } = await ctx.sb.storage
    .from(BUCKET)
    .upload(path, data, { contentType, upsert: false, cacheControl: "3600" });
  if (upErr) throw new UserError(`Envoi du fichier impossible : ${upErr.message}`);
  try {
    return await q<FileRow>(
      ctx.sb
        .from("files")
        .insert({
          id,
          project_id: project.id,
          name: cleanName,
          path,
          mime: contentType,
          size: data.byteLength,
          source: "claude",
          description: description ?? "",
        })
        .select()
        .single(),
    );
  } catch (err) {
    await ctx.sb.storage.from(BUCKET).remove([path]); // pas de fichier orphelin
    throw err;
  }
}

export function registerFileTools(server: McpServer, opts: { localFiles?: boolean } = {}): void {
  defineTool(
    server,
    "ephicasse_save_file",
    {
      title: "Save file / artifact",
      description:
        "Save content as a file in a project's Files tab (shown with a 'Claude' badge). Use it for artifacts you create: HTML pages, SVG, markdown, CSV, JSON, or binary files (images, video) sent as base64. Mime type is inferred from the extension when omitted. Max 50 MB.",
      inputSchema: {
        project: projectRef,
        filename: z.string().min(1).describe("File name with extension, e.g. landing-page.html, logo.svg"),
        content: z.string().describe("File content: plain text (encoding utf8) or base64 data (encoding base64)"),
        encoding: z.enum(["utf8", "base64"]).optional().describe("Default utf8"),
        mime: z.string().optional(),
        description: z.string().optional().describe("Short description shown in the app"),
      },
    },
    async ({ project, filename, content, encoding, mime, description }, ctx) => {
      const p = await resolveProject(ctx, project);
      let data: Buffer;
      if ((encoding ?? "utf8") === "base64") {
        const b64 = content.replace(/^data:[^;]+;base64,/, "").replace(/\s+/g, "");
        if (!/^[A-Za-z0-9+/_-]*={0,2}$/.test(b64)) throw new UserError("Contenu base64 invalide.");
        data = Buffer.from(b64, "base64");
      } else {
        data = Buffer.from(content, "utf8");
      }
      const f = await storeFile(ctx, p, filename, data, mime, description);
      return { message: `Fichier « ${f.name} » enregistré dans « ${p.name} » (${formatBytes(data.byteLength)}).`, file: fileOut(f) };
    },
  );

  defineTool(
    server,
    "ephicasse_prepare_upload",
    {
      title: "Send a big file (video, image…) to a project",
      description:
        "Use this to send any binary or large file you created (video, image, PDF, zip…) to a project, instead of ephicasse_save_file. Returns a one-time upload URL and a ready-to-run curl command: run it from your shell, in the directory holding the file. The user's Ephicasse desktop app then downloads it into Documents/Ephicasse/<project>/Claude/ on their PC. Max 50 MB per file (re-encode bigger videos, e.g. ffmpeg -crf 28). The URL expires after 2 hours.",
      inputSchema: {
        project: projectRef,
        filename: z.string().min(1).describe("File name with extension, e.g. episode-3.mp4"),
        description: z.string().optional(),
        mime: z.string().optional(),
        size: z.number().int().nonnegative().optional().describe("File size in bytes, if known"),
      },
    },
    async ({ project, filename, description, mime, size }, ctx) => {
      if (size !== undefined && size > MAX_FILE_BYTES) {
        throw new UserError(`Fichier trop volumineux (${formatBytes(size)}). Limite : ${formatBytes(MAX_FILE_BYTES)} — ré-encode-le plus léger.`);
      }
      const p = await resolveProject(ctx, project);
      const name = basename(filename.trim());
      const id = randomUUID();
      const contentType = mime?.trim() || mimeFromName(name);
      const path = `${ctx.userId}/${p.id}/${id}-${sanitizeFileName(name)}`;
      const { data, error } = await ctx.sb.storage.from(BUCKET).createSignedUploadUrl(path);
      if (error || !data) throw new UserError(`Préparation de l'envoi impossible : ${error?.message ?? "inconnue"}`);
      await q<FileRow>(
        ctx.sb
          .from("files")
          .insert({ id, project_id: p.id, name, path, mime: contentType, size: size ?? 0, source: "claude", description: description ?? "" })
          .select()
          .single(),
      );
      const curl = `curl -sS --fail -X PUT -H 'Content-Type: ${contentType}' --data-binary @'${name.replace(/'/g, "'\\''")}' '${data.signedUrl}'`;
      return {
        message: `Envoi prêt pour « ${name} » dans « ${p.name} ». Lance la commande curl (depuis le dossier du fichier, ou remplace le chemin après @). Le fichier apparaîtra ensuite dans le dossier Claude du projet sur le PC dès que l'app Ephicasse est ouverte.`,
        upload_url: data.signedUrl,
        method: "PUT",
        headers: { "Content-Type": contentType },
        curl,
      };
    },
  );

  if (opts.localFiles !== false) {
  defineTool(
    server,
    "ephicasse_upload_local_file",
    {
      title: "Upload local file",
      description:
        "Upload a file from this computer's disk (absolute path, or starting with ~) into a project's Files tab. Useful for images, videos or documents generated locally. Max 50 MB.",
      inputSchema: {
        project: projectRef,
        path: z.string().min(1).describe("Local file path"),
        name: z.string().optional().describe("Name to show in Ephicasse (default: the file's name)"),
        description: z.string().optional(),
        mime: z.string().optional(),
      },
    },
    async ({ project, path, name, description, mime }, ctx) => {
      const full = resolve(path.startsWith("~") ? path.replace(/^~/, homedir()) : path);
      let info;
      try {
        info = await stat(full);
      } catch {
        throw new UserError(`Fichier introuvable : ${full}`);
      }
      if (!info.isFile()) throw new UserError(`Ce n'est pas un fichier : ${full}`);
      if (info.size > MAX_FILE_BYTES) {
        throw new UserError(`Fichier trop volumineux (${formatBytes(info.size)}). Limite : ${formatBytes(MAX_FILE_BYTES)}.`);
      }
      const p = await resolveProject(ctx, project);
      const data = await readFile(full);
      const f = await storeFile(ctx, p, name?.trim() || basename(full), data, mime, description);
      return { message: `Fichier « ${f.name} » envoyé dans « ${p.name} » (${formatBytes(data.byteLength)}).`, file: fileOut(f) };
    },
  );
  }

  defineTool(
    server,
    "ephicasse_list_files",
    {
      title: "List project files",
      description: "List the files of a project (images, videos, documents, artifacts), newest first.",
      inputSchema: { project: projectRef },
      annotations: { readOnlyHint: true },
    },
    async ({ project }, ctx) => {
      const p = await resolveProject(ctx, project);
      const rows = await q<FileRow[]>(
        ctx.sb.from("files").select("*").eq("project_id", p.id).order("created_at", { ascending: false }),
      );
      const total = rows.reduce((s, f) => s + Number(f.size), 0);
      return { project: p.name, count: rows.length, total_size: formatBytes(total), files: rows.map(fileOut) };
    },
  );

  defineTool(
    server,
    "ephicasse_read_text_file",
    {
      title: "Read text file",
      description:
        "Read the content of a text-like file (HTML, markdown, SVG, CSV, JSON, code...) stored in Ephicasse, by file id. Long files are truncated.",
      inputSchema: { file_id: z.string().uuid() },
      annotations: { readOnlyHint: true },
    },
    async ({ file_id }, ctx) => {
      const rows = await q<FileRow[]>(ctx.sb.from("files").select("*").eq("id", file_id));
      if (!rows.length) throw new UserError(`Aucun fichier avec l'id ${file_id}.`);
      const f = rows[0];
      if (!isTextMime(f.mime, f.name)) {
        throw new UserError(`« ${f.name} » (${f.mime}) n'est pas un fichier texte lisible.`);
      }
      const { data, error } = await ctx.sb.storage.from(BUCKET).download(f.path);
      if (error || !data) throw new UserError(`Lecture impossible : ${error?.message ?? "fichier vide"}`);
      const text = await data.text();
      const truncated = text.length > MAX_TEXT_CHARS;
      return {
        file: fileOut(f),
        truncated,
        content: truncated ? `${text.slice(0, MAX_TEXT_CHARS)}\n…[tronqué, ${text.length} caractères au total]` : text,
      };
    },
  );
}
