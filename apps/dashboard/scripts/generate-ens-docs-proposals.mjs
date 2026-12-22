#!/usr/bin/env node
/**
 * Builds shared/constants/ens-docs-proposals.json from ensdomains/docs.
 *
 * The ENS docs keep one file per proposal at src/pages/dao/proposals/<term>.<number>.mdx.
 * Its header holds the proposal type (frontmatter `proposal.type`) and the IDs of the
 * votes it covers (on-chain proposal ID or Snapshot proposal hash). That file is the
 * official EP number, so the dashboard maps vote ID -> EP and type from it.
 *
 * Run: node apps/dashboard/scripts/generate-ens-docs-proposals.mjs
 * Set GITHUB_TOKEN to avoid the unauthenticated API rate limit.
 */
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = "ensdomains/docs";
const DIR = "src/pages/dao/proposals";
const OUTPUT = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../shared/constants/ens-docs-proposals.json",
);

// Known copy errors in the docs, found by comparing every vote with its file.
// Each entry is a file whose header repeats another file's title and vote.
const DUPLICATE_FILES = {
  6.8: "6.9", // 6.8.md repeats "Revoke root controller role" (EP 6.9) and its vote
};

const headers = {
  Accept: "application/vnd.github+json",
  ...(process.env.GITHUB_TOKEN
    ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` }
    : {}),
};

const getJson = async (url) => {
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}: ${url}`);
  return res.json();
};

const getText = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}: ${url}`);
  return res.text();
};

const byVersion = (a, b) => {
  const [pa, pb] = [a, b].map((v) => v.split(".").map(Number));
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? -1) - (pb[i] ?? -1);
    if (diff !== 0) return diff;
  }
  return 0;
};

const main = async () => {
  const commit = await getJson(
    `https://api.github.com/repos/${REPO}/commits/master`,
  );
  const ref = commit.sha;
  const files = await getJson(
    `https://api.github.com/repos/${REPO}/contents/${DIR}?ref=${ref}`,
  );

  const proposals = {};
  const titles = {};
  const skipped = [];

  for (const file of files) {
    const ep = file.name.replace(/\.mdx?$/, "");
    if (!/^\d+(\.\d+)+$/.test(ep)) continue;
    if (DUPLICATE_FILES[ep]) {
      skipped.push(`${file.name}: duplicates EP ${DUPLICATE_FILES[ep]}`);
      continue;
    }

    const source = await getText(
      `https://raw.githubusercontent.com/${REPO}/${ref}/${DIR}/${file.name}`,
    );
    // Only the header counts: the body often links other proposals' votes.
    const header = source.split("\n## ")[0];

    // A file whose title carries another EP number is a copy error in the docs.
    const titleNumber = header
      .match(/^# (.+)$/m)?.[1]
      .match(/\[\s*(?:EP\s*)?(\d+(?:\.\d+)+)\s*\]/i)?.[1];
    if (titleNumber && titleNumber !== ep) {
      skipped.push(`${file.name}: title says EP ${titleNumber}`);
      continue;
    }

    const title = header.match(/^# (.+)$/m)?.[1] ?? "";
    titles[ep] = title.replace(/^(\s*\[[^\]]*\]\s*)+/, "").trim();

    const typeMatch = header.match(/type:\s*'(\w+)'/);
    const titleTag = title
      .match(/\[\s*(social|executable|temp check|constitutional)[^\]]*\]/i)?.[1]
      .toLowerCase();
    const type =
      typeMatch?.[1].toLowerCase() ??
      (titleTag === "executable" ? "executable" : titleTag ? "social" : null);

    const ids = header.matchAll(/(0x[0-9a-fA-F]{64})|(?<!\d)(\d{30,})(?!\d)/g);
    for (const [, hash, onchainId] of ids) {
      const id = (hash ?? onchainId).toLowerCase();
      const entry = (proposals[id] ??= { ep: [], type });
      if (!entry.ep.includes(ep)) entry.ep.push(ep);
      entry.ep.sort(byVersion);
    }
  }

  // A vote can be executed under several EPs (e.g. "Execute EP8 and EP10"), but two
  // files with the same title for one vote are a new copy error: add it above.
  for (const [id, { ep }] of Object.entries(proposals)) {
    const names = new Set(ep.map((e) => titles[e].toLowerCase()));
    if (ep.length > 1 && names.size < ep.length) {
      console.warn(`Vote ${id} has duplicate files: EP ${ep.join(", ")}`);
    }
  }

  const sorted = Object.fromEntries(
    Object.entries(proposals).sort(([, a], [, b]) =>
      byVersion(a.ep[0], b.ep[0]),
    ),
  );

  await writeFile(
    OUTPUT,
    `${JSON.stringify({ source: { repo: REPO, path: DIR, ref }, proposals: sorted }, null, 2)}\n`,
  );

  console.log(
    `Wrote ${Object.keys(sorted).length} vote IDs from ${REPO}@${ref.slice(0, 7)} to ${path.relative(process.cwd(), OUTPUT)}`,
  );
  for (const line of skipped) console.warn(`Skipped ${line}`);
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
