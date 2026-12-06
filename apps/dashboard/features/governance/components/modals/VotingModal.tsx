"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Check, User2Icon, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { Address } from "viem";
import { formatUnits } from "viem";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";

import { getRateLimitQueryKey } from "@anticapture/client/hooks";
import type { GetRateLimitPathParamsDaoEnumKey } from "@anticapture/client";

import { LoadingComponent } from "@/features/governance/components/modals/LoadingContent";
import { VoteAlreadyCastContent } from "@/features/governance/components/modals/VoteAlreadyCastContent";
import { VotePendingContent } from "@/features/governance/components/modals/VotePendingContent";
import { VoteSuccessContent } from "@/features/governance/components/modals/VoteSuccessContent";
import { VoteOption } from "@/features/governance/components/proposal-overview/VoteOption";
import { useVoteSubmission } from "@/features/governance/hooks/useVoteSubmission";
import type { ProposalDetails } from "@/features/governance/types";
import {
  relayGaslessVote,
  voteChainReader,
} from "@/features/governance/utils/relayGaslessVote";
import { showCustomToast } from "@/features/governance/utils/showCustomToast";
import { readSubmission } from "@/features/governance/utils/submissionStore";
import { buildTornDelegatedVoteFrom } from "@/features/governance/utils/tornDelegatedVote";
import { voteOnProposal } from "@/features/governance/utils/voteOnProposal";
import {
  canStartVote,
  claimVote,
  getVoteScreen,
  settlementForGaslessVote,
  settlementForWalletVote,
  settleVote,
  type VoteSettlement,
} from "@/features/governance/utils/voteSubmission";
import { BadgeStatus } from "@/shared/components/design-system/badges/badge-status/BadgeStatus";
import { Button } from "@/shared/components/design-system/buttons/button/Button";
import {
  DrawerContent,
  DrawerRoot,
} from "@/shared/components/design-system/drawer";
import { useScreenSize } from "@/shared/hooks";
import {
  useGaslessEligibility,
  useRelayerConfig,
} from "@/shared/hooks/useGaslessRelayer";
import { useDelegators } from "@/shared/hooks/useDelegators";
import daoConfigByDaoId from "@/shared/dao-config";
import { DaoIdEnum } from "@/shared/types/daos";
import { formatProposalTitle } from "@/shared/utils/formatProposalTitle";
import { formatNumberUserReadable } from "@/shared/utils/formatNumberUserReadable";
import {
  isUserRejection,
  mapRelayerError,
} from "@/shared/utils/gaslessRelayerError";

const VOTE_NUMBER = { for: 1, against: 0, abstain: 2 } as const;

const SUPPORT_LABEL: Record<number, "for" | "against" | "abstain"> = {
  1: "for",
  0: "against",
  2: "abstain",
};

const NOTHING_SENT: VoteSettlement = {
  kind: "done",
  outcome: "failed",
  hash: null,
};

interface VotingModalProps {
  isOpen: boolean;
  onClose: () => void;
  proposal: ProposalDetails;
  votingPower: string;
  rawVotingPower: string;
  decimals: number;
  daoId: DaoIdEnum;
}

export const VotingModal = ({
  isOpen,
  onClose,
  proposal,
  votingPower,
  rawVotingPower,
  decimals,
  daoId,
}: VotingModalProps) => {
  const [vote, setVote] = useState<string>("");
  const [comment, setComment] = useState<string>("");
  const [transactionhash, setTransactionhash] = useState<string>("");
  // A vote that landed from this open of the modal. Where votes can be
  // changed the store offers the ballot again, so this keeps the success
  // screen up until the modal is closed.
  const [hasLandedHere, setHasLandedHere] = useState(false);

  const { isMobile } = useScreenSize();

  // Tornado Cash's delegated vote path is binary only, with no abstain.
  const isTorn = daoId === DaoIdEnum.TORN;
  const supportsAbstain = !isTorn;

  // Parse user's voting power to BigInt for calculations
  const userVotingPowerBigInt = BigInt(rawVotingPower || "0");

  // Calculate base votes from proposal
  const baseForVotes = BigInt(proposal?.forVotes || "0");
  const baseAgainstVotes = BigInt(proposal?.againstVotes || "0");
  const baseAbstainVotes = BigInt(proposal?.abstainVotes || "0");

  // Calculate simulated votes based on user's selection
  const simulatedForVotes =
    vote === "for" ? baseForVotes + userVotingPowerBigInt : baseForVotes;
  const simulatedAgainstVotes =
    vote === "against"
      ? baseAgainstVotes + userVotingPowerBigInt
      : baseAgainstVotes;
  const simulatedAbstainVotes =
    vote === "abstain"
      ? baseAbstainVotes + userVotingPowerBigInt
      : baseAbstainVotes;

  // Calculate simulated total (includes user's voting power if any option is selected)
  const simulatedTotalVotes =
    simulatedForVotes + simulatedAgainstVotes + simulatedAbstainVotes;

  // Calculate simulated quorum votes. Standard governors count for + abstain;
  // Tornado counts for + against (see TORNClient.calculateQuorum).
  const simulatedQuorumVotes = isTorn
    ? simulatedForVotes + simulatedAgainstVotes
    : simulatedForVotes + simulatedAbstainVotes;

  const userReadableQuorumVotes = formatNumberUserReadable(
    Number(formatUnits(simulatedQuorumVotes || BigInt(0), decimals)),
  );
  const userReadableQuorum = formatNumberUserReadable(
    Number(formatUnits(BigInt(proposal?.quorum || 0), decimals)),
  );

  // Calculate percentages based on simulated values
  const forPercentage =
    simulatedTotalVotes > BigInt(0)
      ? (Number(simulatedForVotes) / Number(simulatedTotalVotes)) * 100
      : 0;
  const againstPercentage =
    simulatedTotalVotes > BigInt(0)
      ? (Number(simulatedAgainstVotes) / Number(simulatedTotalVotes)) * 100
      : 0;
  const abstainPercentage =
    simulatedTotalVotes > BigInt(0)
      ? (Number(simulatedAbstainVotes) / Number(simulatedTotalVotes)) * 100
      : 0;

  const isQuorumReached =
    Number(simulatedQuorumVotes) >= Number(proposal?.quorum || 0);

  const { address, chain } = useAccount();
  const { data: walletClient } = useWalletClient();
  const daoConfig = daoConfigByDaoId[daoId];
  const daoChain = daoConfig.daoOverview.chain;
  // The relayed vote is read and confirmed on the DAO's own chain. The wallet
  // never sent it, and its provider may be on another chain or refuse the call.
  const publicClient = usePublicClient({ chainId: daoChain.id });
  const queryClient = useQueryClient();

  const canChangeVote = daoConfig.daoOverview.rules?.changeVote ?? false;
  const {
    key: voteKey,
    submission,
    details: voteDetails,
  } = useVoteSubmission(daoId, proposal?.id, address);
  const screen = hasLandedHere
    ? "landed"
    : getVoteScreen(submission, {
        canChangeVote,
        alreadyVoted: voteDetails.alreadyVoted,
      });
  const {
    delegators: tornDelegators,
    loading: isLoadingTornDelegators,
    error: tornDelegatorsError,
    hasNextPage: hasMoreTornDelegators,
    fetchNextPage: fetchMoreTornDelegators,
    fetchingMore: isFetchingMoreTornDelegators,
    refetch: refetchTornDelegators,
  } = useDelegators({
    daoId,
    address: address ?? "",
    orderBy: "amount",
    orderDirection: "desc",
    limit: 1000,
    enabled: isOpen && isTorn && !!address,
  });

  // castDelegatedVote must carry every delegator, so drain the paginated
  // query; a truncated list would silently omit delegated voting power.
  useEffect(() => {
    if (!isOpen || !isTorn || !address) return;
    if (
      tornDelegatorsError ||
      !hasMoreTornDelegators ||
      isFetchingMoreTornDelegators
    )
      return;
    fetchMoreTornDelegators();
  }, [
    isOpen,
    isTorn,
    address,
    tornDelegatorsError,
    hasMoreTornDelegators,
    isFetchingMoreTornDelegators,
    fetchMoreTornDelegators,
  ]);

  const isTornDelegatorListIncomplete =
    isLoadingTornDelegators ||
    isFetchingMoreTornDelegators ||
    !!hasMoreTornDelegators;

  // Submit is held back while these are true, so each needs a visible
  // explanation next to the button: a dead Submit with no reason reads as a
  // bug to the voter.
  const showTornDelegatorsError = isTorn && !!address && !!tornDelegatorsError;
  const showTornDelegatorsLoading =
    isTorn &&
    !!address &&
    !tornDelegatorsError &&
    isTornDelegatorListIncomplete;

  const tornDelegatedVoteAddresses = useMemo(() => {
    if (!isTorn || !address) return undefined;

    return buildTornDelegatedVoteFrom(
      address,
      tornDelegators.map((delegator) => delegator.delegatorAddress as Address),
    );
  }, [address, isTorn, tornDelegators]);

  const { minVotingPower } = useRelayerConfig(daoId);
  const { isEligible: isGaslessEligible, remaining: voteRemaining } =
    useGaslessEligibility(daoId, address, "vote");

  // Opening starts a fresh ballot only when a new submission may start. A
  // vote that is out, landed or in doubt keeps its screen: resetting it here
  // used to put the ballot back while the relayer already had the vote.
  useEffect(() => {
    if (!isOpen) return;
    setHasLandedHere(false);
    if (
      voteKey !== null &&
      !canStartVote(readSubmission(voteKey), canChangeVote)
    ) {
      return;
    }
    setVote("");
    setComment("");
    setTransactionhash("");
  }, [isOpen, voteKey, canChangeVote]);

  // Prevent body scroll when desktop modal is open
  useEffect(() => {
    if (!isMobile) {
      if (isOpen) {
        document.body.classList.add("no-scroll");
      } else {
        document.body.classList.remove("no-scroll");
      }
      return () => {
        document.body.classList.remove("no-scroll");
      };
    }
  }, [isOpen, isMobile]);

  // Handle escape key for desktop modal
  useEffect(() => {
    if (isMobile) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    if (isOpen) {
      document.addEventListener("keydown", handleEscape);
    }
    return () => {
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isOpen, onClose, isMobile]);

  const handleSubmit = async () => {
    if (!address || !chain || !walletClient || !voteKey) return;
    if (vote !== "for" && vote !== "against" && vote !== "abstain") return;
    // Fail closed: an errored or still-paginating delegator query leaves a
    // partial list that would otherwise read as complete and cast without the
    // delegated voting power shown for this account.
    if (isTorn && (isTornDelegatorListIncomplete || tornDelegatorsError))
      return;

    const voteNumber = VOTE_NUMBER[vote];
    // castVoteBySig carries no reason, so a vote with a comment goes through
    // the wallet rather than dropping the comment.
    const isGasless =
      isGaslessEligible &&
      daoConfig.gaslessRelayer === true &&
      comment.trim().length === 0;
    if (isGasless && !publicClient) return;

    // Taken before the first await, so a double click or a reopened modal
    // finds the vote claimed and sends nothing.
    if (
      !claimVote(
        voteKey,
        isGasless ? "gasless" : "wallet",
        voteNumber,
        canChangeVote,
      )
    ) {
      return;
    }
    setTransactionhash("");

    let settlement: VoteSettlement = NOTHING_SENT;
    try {
      if (isGasless && publicClient) {
        const outcome = await relayGaslessVote({
          daoId,
          proposalId: proposal.id,
          support: voteNumber,
          account: { address, type: "json-rpc" },
          signer: walletClient,
          reader: voteChainReader(publicClient),
          onTxSubmitted: setTransactionhash,
        });
        settlement = settlementForGaslessVote(outcome);

        if (outcome.status === "reverted") {
          showCustomToast(
            "Your vote was mined but reverted on-chain.",
            "error",
          );
        }
      } else {
        const outcome = await voteOnProposal(
          vote,
          proposal.id,
          { address, type: "json-rpc" },
          chain,
          daoId,
          walletClient,
          setTransactionhash,
          comment,
          tornDelegatedVoteAddresses,
        );
        if (outcome.status === "reverted") {
          showCustomToast("Your vote transaction reverted on-chain.", "error");
        }
        settlement = settlementForWalletVote(outcome);
      }
    } catch (error) {
      // relayGaslessVote rejects only when nothing was sent: a declined
      // signature, or a relayer refusal before broadcasting. Both are safe to
      // retry, so the ballot comes back.
      console.error(error);
      if (!isUserRejection(error)) {
        showCustomToast(
          mapRelayerError(error, {
            operation: "vote",
            minVotingPower,
            decimals: daoConfig.decimals,
            symbol: daoConfig.name,
          }),
          "error",
        );
      }
    } finally {
      // The relayer counts the attempt against the monthly allowance before it
      // simulates, so a refused or ambiguous relay spends quota too.
      if (isGasless) {
        void queryClient.invalidateQueries({
          queryKey: getRateLimitQueryKey(
            daoId.toLowerCase() as GetRateLimitPathParamsDaoEnumKey,
            address,
          ),
        });
      }
      settleVote(voteKey, settlement);
      if (
        settlement.kind === "done" &&
        settlement.outcome === "landed" &&
        !settlement.alreadyVoted
      ) {
        setHasLandedHere(true);
      }
    }
  };

  const submitDisabled =
    !address ||
    !chain ||
    !vote ||
    !walletClient ||
    !voteKey ||
    screen !== "ballot" ||
    (isTorn &&
      (isTornDelegatorListIncomplete || tornDelegatorsError !== null)) ||
    !rawVotingPower ||
    rawVotingPower === "0";

  const content = (
    <div className="flex h-full flex-col overflow-y-auto">
      {/* Header */}
      <div className="border-border-default mb-4 flex items-start justify-between border-b px-4 py-3">
        <div className="flex flex-col items-start">
          <h2 className="text-primary font-inter text-[16px] font-medium not-italic leading-6">
            Cast Your Vote
          </h2>
          <p className="text-secondary font-inter text-[14px] font-normal not-italic leading-5">
            Once you submit your vote, you cannot change it.
          </p>
        </div>

        <button
          onClick={onClose}
          className="text-secondary hover:text-primary cursor-pointer rounded-sm p-1 transition-colors"
          aria-label="Close"
        >
          <X className="size-5" />
        </button>
      </div>

      {/* Content */}
      {screen === "landed" ? (
        <VoteSuccessContent onClose={onClose} />
      ) : screen === "already-voted" ? (
        <VoteAlreadyCastContent onClose={onClose} />
      ) : screen === "pending" ? (
        <VotePendingContent
          hash={submission.kind === "ambiguous" ? submission.hash : null}
          explorerBaseUrl={daoChain.blockExplorers?.default?.url}
        />
      ) : screen === "in-flight" ? (
        <LoadingComponent
          transactionhash={transactionhash}
          proposalId={proposal?.id as string}
          proposalTitle={formatProposalTitle({
            daoId,
            id: proposal?.id,
            title: (proposal?.title as string) ?? "",
            isOffchain: false,
          })}
          votingPower={votingPower}
          vote={SUPPORT_LABEL[voteDetails.support ?? 2]}
          isGaslessEligible={
            submission.kind === "in-flight" && submission.mode === "gasless"
          }
          voteRemaining={voteRemaining}
        />
      ) : (
        <>
          {/* your vote  */}
          <div className="flex flex-col gap-[6px] p-4">
            <p className="font-inter text-primary text-[12px] font-medium not-italic leading-4">
              Your vote
            </p>

            {/* For vote  */}
            <VoteOption
              vote="for"
              optionPercentage={forPercentage}
              votingPower={simulatedForVotes.toString()}
              onChange={setVote}
              checked={vote === "for"}
              decimals={decimals}
            />

            {/* Against vote  */}
            <VoteOption
              vote="against"
              optionPercentage={againstPercentage}
              votingPower={simulatedAgainstVotes.toString()}
              onChange={setVote}
              checked={vote === "against"}
              decimals={decimals}
            />

            {/* Abstain vote  */}
            {supportsAbstain && (
              <VoteOption
                vote="abstain"
                optionPercentage={abstainPercentage}
                votingPower={simulatedAbstainVotes.toString()}
                onChange={setVote}
                checked={vote === "abstain"}
                decimals={decimals}
              />
            )}

            <div className="border-border-default bg-surface-contrast flex items-center justify-start gap-2 border px-[10px] py-2">
              <User2Icon className="text-secondary size-3.5" />
              <p className="font-inter text-primary text-[14px] font-normal not-italic leading-[20px]">
                Quorum
              </p>
              <p className="font-inter text-secondary text-[14px] font-normal not-italic leading-[20px]">
                {userReadableQuorumVotes} / {userReadableQuorum}
              </p>
              {isQuorumReached ? (
                <BadgeStatus
                  variant="success"
                  iconClassName="text-success!"
                  icon={Check}
                >
                  Reached
                </BadgeStatus>
              ) : (
                <BadgeStatus variant="dimmed">Not Reached</BadgeStatus>
              )}
            </div>
          </div>

          {/* Comment  */}
          <div className="flex flex-col gap-[6px] p-4">
            <p className="font-inter text-primary text-[12px] font-medium not-italic leading-4">
              Comment <span className="text-secondary">(optional)</span>
            </p>
            <textarea
              className="border-border-default text-primary flex h-[100px] w-full items-start gap-2.5 self-stretch rounded-md border bg-transparent px-2.5 py-2 text-[14px] focus:outline-none"
              placeholder="Enter your comment"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
            {isGaslessEligible && comment.trim().length > 0 && (
              <p className="text-warning text-xs">
                Adding a comment requires a wallet transaction (gas fee). Votes
                without comments are gasless.
              </p>
            )}
          </div>
        </>
      )}

      {screen === "ballot" && (
        <div className="border-border-default flex items-center justify-end gap-2 border-t px-4 py-3">
          {showTornDelegatorsError && (
            <p className="text-error mr-auto text-xs leading-4">
              Could not load your delegators, so voting is disabled.{" "}
              <button
                type="button"
                onClick={() => refetchTornDelegators()}
                className="cursor-pointer underline"
              >
                Retry
              </button>
            </p>
          )}
          {showTornDelegatorsLoading && (
            <p className="text-secondary mr-auto text-xs leading-4">
              Loading your delegators...
            </p>
          )}
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            data-ph-event="vote_submit"
            data-ph-source="gov_fe"
            data-umami-event="vote_submit"
            disabled={submitDisabled}
            onClick={handleSubmit}
          >
            Submit
          </Button>
        </div>
      )}
    </div>
  );

  if (isMobile) {
    return (
      <DrawerRoot open={isOpen} onOpenChange={(open) => !open && onClose()}>
        <DrawerContent className="data-[vaul-drawer-direction=bottom]:h-auto data-[vaul-drawer-direction=bottom]:max-h-[90svh]">
          {content}
        </DrawerContent>
      </DrawerRoot>
    );
  }

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center transition-colors ${
        isOpen ? "visible opacity-100" : "invisible opacity-0"
      }`}
    >
      {/* Backdrop with blur */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal content */}
      <div
        className={`border-border-default bg-surface-default relative z-10 mx-4 w-full max-w-[600px] border shadow-lg transition-all duration-200 ${
          isOpen ? "translate-y-0 scale-100" : "translate-y-4 scale-95"
        }`}
      >
        {content}
      </div>
    </div>
  );
};
