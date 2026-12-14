// Keep the full Russian notices available before sign-in, even offline.
import { readFile, writeFile } from "node:fs/promises";
const docs = {};
for (const slug of ["privacy", "terms"]) {
  const html = await readFile(
    new URL(
      "../../../design/prototypes/lemma/" + slug + "/index.html",
      import.meta.url,
    ),
    "utf8",
  );
  const main = html.split("<main>")[1].split("</main>")[0];
  const nodes = [...main.matchAll(/<(h1|h2|p|li)\b[^>]*>([\s\S]*?)<\/\1>/g)];
  if (!nodes.length || nodes[0][1] !== "h1")
    throw Error("Missing legal notice: " + slug);
  docs[slug] = nodes.map(([, tag, body]) => ({
    tag,
    text: body
      .replace(/<[^>]*>/g, "")
      .replace(/\s+/g, " ")
      .replaceAll("&amp;", "&")
      .replaceAll("&nbsp;", " ")
      .trim(),
  }));
}
await writeFile(
  new URL("../src/safety/legal.json", import.meta.url),
  JSON.stringify(docs, null, 2) + "\n",
);
