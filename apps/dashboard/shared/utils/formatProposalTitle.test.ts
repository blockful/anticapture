import { DaoIdEnum } from "@/shared/types/daos";

import { formatProposalTitle, parseProposalTitle } from "./formatProposalTitle";

// Real ENS proposals as the API returns them, with the EP the ENS docs give them.
const onchain = (id: string, title: string) =>
  formatProposalTitle({ daoId: DaoIdEnum.ENS, id, title, isOffchain: false });
const snapshot = (id: string, title: string) =>
  formatProposalTitle({ daoId: DaoIdEnum.ENS, id, title, isOffchain: true });

describe("formatProposalTitle", () => {
  describe("votes listed in the ENS docs", () => {
    it("replaces a wrong number with the docs EP", () => {
      expect(
        onchain(
          "45402179622316441394139979097514597399865468312011562941203078514615705423505",
          "[6.48][Executable] Renewal of the Security Council (Term 2)",
        ),
      ).toBe("[EP 6.49] [Executable] Renewal of the Security Council (Term 2)");
    });

    it("adds the type when the title has none", () => {
      expect(
        onchain(
          "30153206728472299340257495645753485226870528642942223493225654414745632348879",
          "[EP 6.49] SPP3: Cohort Recommendation",
        ),
      ).toBe("[EP 6.51] [Executable] SPP3: Cohort Recommendation");
    });

    it("adds the number when the title has none", () => {
      expect(
        onchain(
          "42524979896803285837776370636134389407867034021879791462477783237030656381157",
          "[Executable] Enable L2 Reverse Registrars and new .eth registrar controller",
        ),
      ).toBe(
        "[EP 6.16] [Executable] Enable L2 Reverse Registrars and new .eth registrar controller",
      );
    });

    it("fixes a Snapshot vote numbered by the forum", () => {
      expect(
        snapshot(
          "0x3e7acd4a47b246382bf9a3aeb71d0fd1562d38dbb9f7b7760445cf9731229b9d",
          "[6.47] [Social] Election of the New ENS DAO Security Council",
        ),
      ).toBe("[EP 6.50] [Social] Election of the New ENS DAO Security Council");
    });

    it("reads the number after the type tag", () => {
      expect(
        snapshot(
          "0x1ab7ef84f6e904582d5b5b921944b5b1a8e36dbff1f1248fde87fef02b046816",
          "[Social] [EP2.2.5] Selection of an ENS endowment fund manager",
        ),
      ).toBe("[EP 2.2.5] [Social] Selection of an ENS endowment fund manager");
    });

    it("keeps a Temp Check tag, as the docs do", () => {
      expect(
        snapshot(
          "0xf0ad5ad5a1ee353a65424a83e74f2b8846b16885a4be99af26b5162bfa78c644",
          "[6.31] [Temp Check] Delegation Incentives Program",
        ),
      ).toBe("[EP 6.31] [Temp Check] Delegation Incentives Program");
    });

    it("ignores the duplicated 6.8 file in the docs", () => {
      expect(
        onchain(
          "83558494563463316177076768398348085020294312678713085260352382286714788322618",
          "[EP6.7] [Executable] Revoke root controller role from legacy ENS multisig",
        ),
      ).toBe(
        "[EP 6.9] [Executable] Revoke root controller role from legacy ENS multisig",
      );
    });

    it("lists every EP when one vote executed several", () => {
      expect(
        onchain(
          "82659277767818009782194204088226418907972756681918239480374274857360772298879",
          "Execute EP8 and EP10",
        ),
      ).toBe("[EP 1.4 / 1.6] [Executable] Execute EP8 and EP10");
    });

    it("keeps an already correct title as it is", () => {
      expect(
        onchain(
          "103727552069485114370289118760519929157657207659236887832122369454255184795333",
          "[EP 6.39] [Executable] Treasury Flow Automation",
        ),
      ).toBe("[EP 6.39] [Executable] Treasury Flow Automation");
    });
  });

  describe("votes missing from the ENS docs", () => {
    it("marks an on-chain proposal tagged Social as Executable", () => {
      expect(
        onchain(
          "29869795646732068004798516302146892294228731133327210892747948610417217569076",
          "[7.2] [Social] Funding Request: ENS Meta-Governance Working Group Term 7 (Oct. Window)",
        ),
      ).toBe(
        "[EP 7.2] [Executable] Funding Request: ENS Meta-Governance Working Group Term 7 (Oct. Window)",
      );
    });

    it("tags an on-chain proposal with no prefix as Executable", () => {
      expect(
        onchain(
          "51915723803355532053585313225201979004629663092454892570706465301184496475762",
          "Activate ENSv2",
        ),
      ).toBe("[Executable] Activate ENSv2");
    });

    it("keeps an on-chain proposal already tagged Executable", () => {
      expect(
        onchain(
          "102159974747689246488319732826147658361309044215736607280907516374293645377534",
          "[Executable] Upgrade DNSSEC oracle and registrar for the 2026 root KSK rollover",
        ),
      ).toBe(
        "[Executable] Upgrade DNSSEC oracle and registrar for the 2026 root KSK rollover",
      );
    });

    it("leaves a Snapshot vote's number and tag to the proposer", () => {
      // 2022 numbering, before terms: the docs file for it (1.3.2) holds another EP.
      expect(
        snapshot(
          "0x8b68ebc34b590488000bd5a73c7fe1e66e7d405ab26eda7c0c8191230363d4d0",
          "[EP7.2] [Executable] Q1 & Q2 2022 ENS Ecosystem WG Budget",
        ),
      ).toBe("[EP 7.2] [Executable] Q1 & Q2 2022 ENS Ecosystem WG Budget");
    });

    it("leaves a Snapshot vote with no prefix untouched", () => {
      expect(
        snapshot(
          "0xd42e261f9bf298bb5a793ee230a5f1a164db6c47e9656aaa83cf2ad4c4798832",
          "2025 Meta-Governance Working Group Steward Election, Term 6",
        ),
      ).toBe("2025 Meta-Governance Working Group Steward Election, Term 6");
    });
  });

  it("returns other DAOs' titles unchanged", () => {
    expect(
      formatProposalTitle({
        daoId: DaoIdEnum.UNISWAP,
        id: "93",
        title: "[6.48][Social] Something",
        isOffchain: false,
      }),
    ).toBe("[6.48][Social] Something");
  });
});

describe("parseProposalTitle", () => {
  it.each([
    [
      "[5.22] [EXECUTABLE PROPOSAL] ENSv2 Development Funding",
      {
        number: "5.22",
        typeTag: "EXECUTABLE PROPOSAL",
        name: "ENSv2 Development Funding",
      },
    ],
    [
      "[EP 6.13] [Corrected] [Executable] - SPP Season 2 Implementation",
      {
        number: "6.13",
        typeTag: "Executable",
        name: "[Corrected] SPP Season 2 Implementation",
      },
    ],
    [
      "[EP6.7] [Executable] Revoke root controller role from legacy ENS multisig",
      {
        number: "6.7",
        typeTag: "Executable",
        name: "Revoke root controller role from legacy ENS multisig",
      },
    ],
    [
      "Execute EP8 and EP10",
      { number: null, typeTag: null, name: "Execute EP8 and EP10" },
    ],
  ])("parses %s", (title, expected) => {
    expect(parseProposalTitle(title)).toEqual(expected);
  });
});
