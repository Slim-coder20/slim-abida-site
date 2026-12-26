import { prisma } from "@/lib/prisma";

// Transforme la question du visiteur en vecteur
async function embedQuery(question: string): Promise<number[]> {
  const res = await fetch("https://ai.mongodb.com/v1/embeddings", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.VOYAGE_API_KEY}`,
    },
    body: JSON.stringify({ model: "voyage-4", input: [question], input_type: "query" }),
  });
  if (!res.ok) throw new Error(`Voyage ${res.status} : ${await res.text()}`);
  const { data } = (await res.json()) as { data: { embedding: number[] }[] };
  return data[0].embedding;
}

// Les 5 morceaux dont le sens est le plus proche (<=> : distance cosinus)
async function searchChunks(question: string): Promise<string> {
  const vector = JSON.stringify(await embedQuery(question));
  const rows = await prisma.$queryRaw<{ content: string }[]>`
    SELECT "content" FROM "DocumentChunk"
    ORDER BY "embedding" OPERATOR(extensions.<=>) ${vector}::extensions.vector
    LIMIT 5`;
  return rows.map((row) => row.content).join("\n---\n");
}

// Les prochains concerts, lus en direct dans la base
async function upcomingConcerts(): Promise<string> {
  const concerts = await prisma.concert.findMany({
    where: { date: { gte: new Date() } },
    orderBy: { date: "asc" },
    take: 10,
  });
  if (concerts.length === 0) return "Aucun concert annoncé pour le moment.";

  return concerts
    .map((c) => {
      const date = c.date.toLocaleDateString("fr-FR", {
        dateStyle: "full",
        timeZone: "Europe/Paris",
      });
      return [date, c.title, c.venue, c.location, c.ticketUrl].filter(Boolean).join(" | ");
    })
    .join("\n");
}

export async function buildContext(question: string): Promise<string> {
  const [chunks, concerts] = await Promise.all([searchChunks(question), upcomingConcerts()]);
  return `<informations>\n${chunks}\n</informations>\n<prochains_concerts>\n${concerts}\n</prochains_concerts>`;
}
