import { prisma } from "@/lib/prisma";

// Transforme la question du visiteur en vecteur
async function embedQuery(question: string): Promise<number[]> {
  const res = await fetch("https://ai.mongodb.com/v1/embeddings", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.VOYAGE_API_KEY}`,
    },
    body: JSON.stringify({
      model: "voyage-4",
      input: [question],
      input_type: "query",
    }),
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

// Secours : si la recherche échoue (limite Voyage), on transmet tout l'index
async function relevantChunks(question: string): Promise<string> {
  try {
    return await searchChunks(question);
  } catch (error) {
    console.warn("Recherche indisponible, envoi de tout l'index :", error);
    const rows = await prisma.$queryRaw<{ content: string }[]>`
      SELECT "content" FROM "DocumentChunk" LIMIT 40`;
    return rows.map((row) => row.content).join("\n---\n");
  }
}

// Les concerts à venir et passés, lus en direct dans la base
async function concertsContext(): Promise<string> {
  const concerts = await prisma.concert.findMany({
    orderBy: { date: "desc" },
    take: 50,
  });
  const now = new Date();

  const format = (list: typeof concerts) =>
    list
      .map((c) => {
        const date = c.date.toLocaleDateString("fr-FR", {
          dateStyle: "full",
          timeZone: "Europe/Paris",
        });
        // Le lien de billetterie n'est utile que pour un concert à venir
        const ticket = c.date >= now ? c.ticketUrl : null;
        return [date, c.title, c.venue, c.location, ticket]
          .filter(Boolean)
          .join(" | ");
      })
      .join("\n") || "Aucun concert enregistré.";

  const upcoming = concerts.filter((c) => c.date >= now).reverse(); // le plus proche d'abord
  const past = concerts.filter((c) => c.date < now);

  return `<prochains_concerts>\n${format(upcoming)}\n</prochains_concerts>\n<concerts_passes>\n${format(past)}\n</concerts_passes>`;
}

// La démarche de réservation : un texte fixe, transmis à chaque question
function bookingSteps(): string {
  return `<reservation_cours_de_basse>
1. Ouvrir la page PEDAGO du site (/pedago).
2. Cliquer sur « Prendre rendez-vous » (en anglais : « Book appointment »), ce qui ouvre la page d'inscription.
3. Avec un compte existant : cliquer sur « Se connecter » (/login). Sans compte : en créer un, puis se connecter.
4. Dans l'espace utilisateur, ouvrir « Mes Rendez-vous » (/user/appointments) et planifier le cours.
</reservation_cours_de_basse>`;
}

export async function buildContext(question: string): Promise<string> {
  const [chunks, concerts] = await Promise.all([
    relevantChunks(question),
    concertsContext(),
  ]);
  return `<informations>\n${chunks}\n</informations>\n${concerts}\n${bookingSteps()}`;
}
