import ensDocsProposals from "@/shared/constants/ens-docs-proposals.json";
import { DaoIdEnum } from "@/shared/types/daos";

type DocsProposal = { ep: string[]; type: string | null };

// Vote ID (on-chain proposal ID or Snapshot hash, lowercase) -> EP from the ENS docs.
// Regenerate with `node apps/dashboard/scripts/generate-ens-docs-proposals.mjs`.
const ENS_DOCS_PROPOSALS: Record<string, DocsProposal> =
  ensDocsProposals.proposals;

const LEADING_TAGS = /^\s*((?:\[[^\]]*\]\s*)+)/;
const NUMBER_TAG = /^\[\s*(?:EP\s*)?(\d+(?:\.\d+)*)\s*\]$/i;
const TYPE_TAG =
  /^\[\s*(social|executable|temp check|constitutional)[^\]]*\]$/i;

type ParsedTitle = {
  number: string | null;
  typeTag: string | null;
  name: string;
};

/**
 * Splits "[EP 6.39] [Executable] Treasury Flow Automation" into the number, the
 * type tag and the name. Leading tags that are neither ("[Corrected]") stay in
 * the name. Proposers write the prefix many ways: "[6.48][Executable]",
 * "[Social] [EP2.2.5]", "[5.22] [EXECUTABLE PROPOSAL]".
 */
export const parseProposalTitle = (title: string): ParsedTitle => {
  const leading = title.match(LEADING_TAGS)?.[1] ?? "";
  const tags = leading.match(/\[[^\]]*\]/g) ?? [];

  let number: string | null = null;
  let typeTag: string | null = null;
  const kept: string[] = [];

  for (const tag of tags) {
    const numberMatch = tag.match(NUMBER_TAG);
    if (numberMatch && !number) {
      number = numberMatch[1];
      continue;
    }
    if (TYPE_TAG.test(tag) && !typeTag) {
      typeTag = tag.slice(1, -1).trim();
      continue;
    }
    kept.push(tag);
  }

  const rest = title
    .slice(leading.length)
    .replace(/^\s*[-–:]\s*/, "")
    .trim();

  return { number, typeTag, name: [...kept, rest].filter(Boolean).join(" ") };
};

const capitalize = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();

// "Temp Check" and "Constitutional Amendment" are kinds of social proposal, and the
// docs keep them in the title ("[6.31][Temp Check] ..."). Spelling variants
// such as "EXECUTABLE PROPOSAL" become the plain type.
const canonicalTag = (tag: string) => {
  const lower = tag.toLowerCase();
  if (lower.startsWith("exec")) return "Executable";
  if (lower.startsWith("temp check")) return "Temp Check";
  if (lower.startsWith("constitutional")) return "Constitutional Amendment";
  return "Social";
};

const tagType = (tag: string) =>
  tag.toLowerCase().startsWith("exec") ? "executable" : "social";

// "[6.49][Executable] Name": the number and the type sit together, with no "EP",
// since the type tag already says what kind of proposal it is.
const compose = (
  numbers: string | null,
  typeTag: string | null,
  name: string,
) => {
  const prefix = `${numbers ? `[${numbers}]` : ""}${typeTag ? `[${typeTag}]` : ""}`;
  return [prefix, name].filter(Boolean).join(" ");
};

/**
 * Returns the title to display as "[6.39][Executable] Name".
 *
 * - A vote listed in the ENS docs takes its EP number and type from the docs. A vote
 *   that executed several EPs lists them all ("[1.4, 1.6][Executable]").
 * - An on-chain vote missing from the docs keeps the proposer's number and is always
 *   Executable, since on-chain proposals are executable by definition.
 * - A Snapshot vote missing from the docs keeps the proposer's number and tag: the
 *   docs have not ruled on it (old votes, steward elections, Term 7 backlog).
 *
 * Other DAOs, and titles with nothing to fix, are returned unchanged.
 */
export const formatProposalTitle = ({
  daoId,
  id,
  title,
  isOffchain,
}: {
  daoId: DaoIdEnum | string | undefined;
  id: string | undefined;
  title: string;
  isOffchain: boolean;
}): string => {
  if (!title || !id || daoId?.toUpperCase() !== DaoIdEnum.ENS) return title;

  const parsed = parseProposalTitle(title);
  const docs = ENS_DOCS_PROPOSALS[id.toLowerCase()];

  if (docs) {
    const tag =
      parsed.typeTag && (!docs.type || tagType(parsed.typeTag) === docs.type)
        ? canonicalTag(parsed.typeTag)
        : docs.type && capitalize(docs.type);
    return compose(docs.ep.join(", "), tag, parsed.name);
  }

  if (!isOffchain) return compose(parsed.number, "Executable", parsed.name);

  if (!parsed.number && !parsed.typeTag) return title;
  return compose(
    parsed.number,
    parsed.typeTag && canonicalTag(parsed.typeTag),
    parsed.name,
  );
};
