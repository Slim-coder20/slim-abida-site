import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { translations } from "../lib/translations";

type Chunk = { source: string; lang: "fr" | "en"; content: string };

const prisma = new PrismaClient();
const MAX_LENGTH = 1200;

// Regroupe des paragraphes sans dépasser MAX_LENGTH, avec un titre pour le contexte
function split(title: string, paragraphs: string[]): string[] {
  const chunks: string[] = [];
  let current = "";
  for (const p of paragraphs) {
    if (current && current.length + p.length > MAX_LENGTH) {
      chunks.push(`${title}\n${current}`);
      current = "";
    }
    current += (current ? "\n" : "") + p;
  }
  if (current) chunks.push(`${title}\n${current}`);
  return chunks;
}

// Textes FR et EN du site
function siteChunks(): Chunk[] {
  return (["fr", "en"] as const).flatMap((lang) => {
    const t = translations[lang];
    return [
      [t.about.title, t.about.bio],
      [t.news.title, t.news.description],
      [t.pedago.title, t.pedago.description, t.pedago.courses.bass.description],
    ].flatMap(([title, ...texts]) =>
      split(title, texts).map((content) => ({ source: "site", lang, content }))
    );
  });
}

// EPK : un ou plusieurs morceaux par <section>, sans le code HTML
function epkChunks(): Chunk[] {
  const html = readFileSync("public/epk/index.html", "utf8").replace(
    /<(script|style|svg)\b[\s\S]*?<\/\1>|<!--[\s\S]*?-->/g,
    ""
  );
  const ignored = ["Copier", "Lire la bio", "Lire l'article"];

  return (html.match(/<section\b[\s\S]*?<\/section>/g) ?? []).flatMap((section) => {
    const lines = section
      .replace(/<[^>]+>/g, "\n")
      .replace(/&amp;/g, "&")
      .replace(/&nbsp;/g, " ")
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line && !ignored.includes(line) && !line.includes("navigateur"));
    return split("Slim Abida (dossier de presse)", lines).map((content) => ({
      source: "epk",
      lang: "fr" as const,
      content,
    }));
  });
}

// Envoie tous les morceaux à Voyage en une seule requête
async function embed(texts: string[]): Promise<number[][]> {
  const res = await fetch("https://ai.mongodb.com/v1/embeddings", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.VOYAGE_API_KEY}`,
    },
    body: JSON.stringify({ model: "voyage-4", input: texts, input_type: "document" }),
  });
  if (!res.ok) throw new Error(`Voyage ${res.status} : ${await res.text()}`);
  const { data } = (await res.json()) as { data: { embedding: number[] }[] };
  return data.map((item) => item.embedding);
}

async function main() {
  if (!process.env.VOYAGE_API_KEY) throw new Error("VOYAGE_API_KEY manquante");

  const chunks = [...siteChunks(), ...epkChunks()];
  console.log(`${chunks.length} morceaux à indexer`);
  const vectors = await embed(chunks.map((c) => c.content));

  // Transaction : l'ancien index n'est remplacé que si tout réussit
  await prisma.$transaction([
    prisma.$executeRaw`DELETE FROM "DocumentChunk"`,
    ...chunks.map(
      (c, i) => prisma.$executeRaw`
        INSERT INTO "DocumentChunk" ("source", "lang", "content", "embedding")
        VALUES (${c.source}, ${c.lang}, ${c.content}, ${JSON.stringify(vectors[i])}::extensions.vector)`
    ),
  ]);
  console.log("Index mis à jour");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
