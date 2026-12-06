"use client";

import { CheckCircle2, CircleMinus, XCircle } from "lucide-react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { useMemo } from "react";
import type { ReactNode } from "react";
import type { Address } from "viem";
import { useAccount } from "wagmi";

import { OffchainProposalBadge } from "@/features/governance/components/proposal-overview/OffchainProposalBadge";
import { CalldataReviewedBadge } from "@/features/governance/components/proposal-overview/CalldataReviewedBadge";
import { ProposalSourceBadge } from "@/features/governance/components/proposal-overview/ProposalSourceBadge";
import type { OffchainProposalItem as OffchainProposalData } from "@/features/governance/hooks/useOffchainProposals";
import type { Proposal } from "@/features/governance/types";
import { ProposalState, ProposalStatus } from "@/features/governance/types";
import { formatProposalTitle } from "@/shared/utils/formatProposalTitle";
import { getTimeText } from "@/features/governance/utils/getTimeText";
import {
  getOffchainProposalStatusView,
  normalizeChoices,
  normalizeScores,
} from "@/features/governance/utils/offchainProposal";
import { EnsAvatar } from "@/shared/components/design-system/avatars/ens-avatar/EnsAvatar";
import { BadgeStatus } from "@/shared/components/design-system/badges";
import { BulletDivider } from "@/shared/components/design-system/section";
import { Tooltip } from "@/shared/components/design-system/tooltips/Tooltip";
import daoConfigByDaoId from "@/shared/dao-config";
import { useAccountPower } from "@/features/governance/hooks/useAccountPower";
import type { DaoIdEnum } from "@/shared/types/daos";
import { cn } from "@/shared/utils/cn";
import { formatNumberUserReadable } from "@/shared/utils/formatNumberUserReadable";
import { getDaoProposalPath } from "@/shared/utils/whitelabel";

type ProposalItemProps =
  | { proposal: Proposal; offchainProposal?: never; className?: string }
  | {
      proposal?: never;
      offchainProposal: OffchainProposalData;
      className?: string;
    };

export const getTextStatusColor = (status: ProposalStatus) => {
  switch (status) {
    case ProposalStatus.PENDING:
      return "text-warning";
    case ProposalStatus.ONGOING:
      return "text-link";
    case ProposalStatus.EXECUTED:
      return "text-success";
    case ProposalStatus.DEFEATED:
      return "text-error";
    case ProposalStatus.CANCELED:
      return "text-error";
    case ProposalStatus.QUEUED:
      return "text-success";
    case ProposalStatus.PENDING_EXECUTION:
      return "text-warning";
    case ProposalStatus.PASSED:
    case ProposalStatus.SUCCEEDED:
      return "text-success";
    case ProposalStatus.EXPIRED:
      return "text-error";
    case ProposalStatus.REJECTED:
      return "text-error";
    case ProposalStatus.NO_QUORUM:
      return "text-secondary";
    case ProposalStatus.CLOSED:
      return "text-secondary";
    default:
      return "text-secondary";
  }
};

export const getStatusColorBar = (status: ProposalStatus) => {
  switch (status) {
    case ProposalStatus.PENDING:
      return "bg-warning";
    case ProposalStatus.ONGOING:
      return "bg-link";
    case ProposalStatus.EXECUTED:
      return "bg-success";
    case ProposalStatus.DEFEATED:
      return "bg-error";
    case ProposalStatus.CANCELED:
      return "bg-error";
    case ProposalStatus.QUEUED:
      return "bg-success";
    case ProposalStatus.PENDING_EXECUTION:
      return "bg-warning";
    case ProposalStatus.PASSED:
    case ProposalStatus.SUCCEEDED:
      return "bg-success";
    case ProposalStatus.EXPIRED:
      return "bg-error";
    case ProposalStatus.NO_QUORUM:
      return "bg-secondary";
    case ProposalStatus.CLOSED:
      return "bg-secondary";
    default:
      return "bg-secondary";
  }
};

export const getBackgroundStatusColor = (status: ProposalStatus) => {
  switch (status) {
    case ProposalStatus.PENDING:
      return "bg-surface-opacity-warning";
    case ProposalStatus.ONGOING:
      return "bg-surface-opacity-brand";
    case ProposalStatus.EXECUTED:
      return "bg-surface-opacity-success";
    case ProposalStatus.DEFEATED:
      return "bg-surface-opacity-error";
    case ProposalStatus.CANCELED:
      return "bg-surface-opacity-error";
    case ProposalStatus.QUEUED:
      return "bg-surface-opacity-success";
    case ProposalStatus.PENDING_EXECUTION:
      return "bg-surface-opacity-warning";
    case ProposalStatus.PASSED:
    case ProposalStatus.SUCCEEDED:
      return "bg-surface-opacity-success";
    case ProposalStatus.EXPIRED:
      return "bg-surface-opacity-error";
    case ProposalStatus.REJECTED:
      return "bg-surface-opacity-error";
    case ProposalStatus.NO_QUORUM:
      return "bg-surface-opacity";
    case ProposalStatus.CLOSED:
      return "bg-surface-opacity";
    default:
      return "bg-surface-opacity";
  }
};

export const getStatusText = (status: ProposalStatus) => {
  switch (status) {
    case ProposalStatus.PENDING:
      return "Pending";
    case ProposalStatus.ONGOING:
      return "Ongoing";
    case ProposalStatus.EXECUTED:
      return "Executed";
    case ProposalStatus.DEFEATED:
      return "Defeated";
    case ProposalStatus.CANCELED:
      return "Cancelled";
    case ProposalStatus.QUEUED:
      return "Queued";
    case ProposalStatus.PENDING_EXECUTION:
      return "Pending Execution";
    case ProposalStatus.PASSED:
      return "Passed";
    case ProposalStatus.SUCCEEDED:
      return "Pending Queue";
    case ProposalStatus.EXPIRED:
      return "Expired";
    case ProposalStatus.REJECTED:
      return "Rejected";
    case ProposalStatus.NO_QUORUM:
      return "No Quorum";
    case ProposalStatus.CLOSED:
      return "Closed";
    default:
      return status;
  }
};

type ProposalVoterBadgeProps = {
  address: string;
  daoId: DaoIdEnum;
  proposalId: string;
  decimals: number;
};

const ProposalVoterBadge = ({
  address,
  daoId,
  proposalId,
  decimals,
}: ProposalVoterBadgeProps) => {
  const {
    data: { votes },
  } = useAccountPower({ address, daoId, proposalId, decimals });
  const supportValue =
    votes?.items[0]?.support != null
      ? Number(votes.items[0].support)
      : undefined;

  if (supportValue === undefined) return null;

  const variant =
    supportValue === 1 ? "success" : supportValue === 0 ? "error" : "dimmed";
  const icon =
    supportValue === 1
      ? CheckCircle2
      : supportValue === 0
        ? XCircle
        : CircleMinus;

  return (
    <>
      <BulletDivider />
      <BadgeStatus variant={variant} icon={icon}>
        You voted{" "}
        {supportValue === 1
          ? "For"
          : supportValue === 0
            ? "Against"
            : "Abstain"}
      </BadgeStatus>
    </>
  );
};

type VoteProgressSegment = {
  key: string;
  percentage: number | string;
  value: number;
  className: string;
};

type ProposalQuorumProgressProps = {
  segments: VoteProgressSegment[];
  quorumPercentage: number;
  quorumLabel: string;
  quorumMarkerLabel: string;
  tooltipContent: ReactNode;
};

const ProposalQuorumProgress = ({
  segments,
  quorumPercentage,
  quorumLabel,
  quorumMarkerLabel,
  tooltipContent,
}: ProposalQuorumProgressProps) => {
  const showQuorumMarker = quorumPercentage < 100;

  return (
    <Tooltip
      asChild
      disableMobileClick
      triggerClassName="w-full"
      tooltipContent={tooltipContent}
    >
      <div className="flex min-h-7 w-full flex-col justify-center pt-1">
        <div className="flex w-full items-center justify-center gap-2 py-1.5">
          <div className="bg-surface-hover relative flex h-1.5 w-full overflow-visible">
            {segments.map((segment) => (
              <div
                key={segment.key}
                style={{ width: `${segment.percentage}%` }}
                className={cn(
                  segment.className,
                  "h-full transition-[width] duration-300",
                  segment.value > 0 && "min-w-[2px]",
                )}
              />
            ))}
            {showQuorumMarker && (
              <div
                aria-label={quorumMarkerLabel}
                className="bg-primary outline-surface-default absolute left-1/2 top-1/2 h-3.5 w-[3px] -translate-y-1/2 outline-2"
                style={{ left: `${quorumPercentage}%` }}
              />
            )}
          </div>
        </div>
        <div className="relative flex h-4 w-full">
          {showQuorumMarker && (
            <div
              style={{
                left: `${quorumPercentage}%`,
                transform: `translateX(-${quorumPercentage}%)`,
              }}
              className="font-inter text-secondary absolute flex h-4 items-center justify-center gap-2 whitespace-nowrap text-xs font-medium not-italic leading-4"
            >
              {quorumLabel}
            </div>
          )}
        </div>
      </div>
    </Tooltip>
  );
};

export const ProposalItem = ({
  proposal,
  offchainProposal,
  className,
}: ProposalItemProps) => {
  const daoIdParam = useParams().daoId as string;
  const daoId = daoIdParam.toUpperCase() as DaoIdEnum;
  const pathname = usePathname();
  const { address } = useAccount();
  const decimals = daoConfigByDaoId[daoId].decimals;

  const {
    offchainScores,
    totalOffchainVotes,
    offchainForVotes,
    offchainAgainstVotes,
    offchainAbstainVotes,
    offchainForPercentage,
    offchainAgainstPercentage,
    offchainAbstainPercentage,
    leadingChoice,
  } = useMemo(() => {
    const scores = normalizeScores(offchainProposal?.scores);
    const choices = normalizeChoices(offchainProposal?.choices);

    if (!offchainProposal)
      return {
        offchainScores: scores,
        totalOffchainVotes: 0,
        offchainForVotes: 0,
        offchainAgainstVotes: 0,
        offchainAbstainVotes: 0,
        offchainForPercentage: 0,
        offchainAgainstPercentage: 0,
        offchainAbstainPercentage: 0,
        leadingChoice: null,
      };

    const items = choices.map((label, i) => ({
      label,
      score: scores[i] ?? 0,
    }));
    const total = items.reduce((sum, c) => sum + c.score, 0);
    const withPct = items.map((c) => ({
      ...c,
      percentage: total > 0 ? (c.score / total) * 100 : 0,
    }));

    const forItem = withPct.find((c) => c.label.toLowerCase() === "for");
    const againstItem = withPct.find(
      (c) => c.label.toLowerCase() === "against",
    );
    const abstainItem = withPct.find(
      (c) => c.label.toLowerCase() === "abstain",
    );

    // Polls with more than two options surface which option is leading
    const leading =
      withPct.length > 2 && total > 0
        ? withPct.reduce((max, c) => (c.score > max.score ? c : max))
        : null;

    return {
      offchainScores: scores,
      totalOffchainVotes: total,
      offchainForVotes: forItem?.score ?? 0,
      offchainAgainstVotes: againstItem?.score ?? 0,
      offchainAbstainVotes: abstainItem?.score ?? 0,
      offchainForPercentage: forItem?.percentage ?? 0,
      offchainAgainstPercentage: againstItem?.percentage ?? 0,
      offchainAbstainPercentage: abstainItem?.percentage ?? 0,
      leadingChoice: leading,
    };
  }, [offchainProposal]);

  if (offchainProposal) {
    const {
      status,
      offchainStatus,
      winner: offchainWinner,
    } = getOffchainProposalStatusView({
      type: offchainProposal.type ?? "single-choice",
      start: offchainProposal.start,
      end: offchainProposal.end,
      scores: offchainScores,
      scoresTotal: offchainProposal.scoresTotal,
      choices: offchainProposal.choices ?? [],
      quorum: offchainProposal.quorum,
    });
    const isBasic = offchainProposal.type === "basic";
    const timeText = getTimeText(
      String(offchainProposal.start),
      String(offchainProposal.end),
    );
    const encodedId = encodeURIComponent(offchainProposal.id);
    const offchainQuorum = offchainProposal.quorum ?? 0;
    const offchainQuorumPercentage =
      totalOffchainVotes > 0 ? (offchainQuorum / totalOffchainVotes) * 100 : 0;
    const hasOffchainQuorumMarker =
      isBasic && offchainQuorum > 0 && offchainQuorumPercentage < 100;
    const offchainBarTooltip = (
      <div className="flex flex-col gap-0.5 text-xs">
        <span>
          For: {formatNumberUserReadable(offchainForVotes)} (
          {offchainForPercentage.toFixed(0)}%)
        </span>
        <span>
          Against: {formatNumberUserReadable(offchainAgainstVotes)} (
          {offchainAgainstPercentage.toFixed(0)}%)
        </span>
        <span>
          Abstain: {formatNumberUserReadable(offchainAbstainVotes)} (
          {offchainAbstainPercentage.toFixed(0)}%)
        </span>
        {offchainQuorum > 0 && (
          <span>
            Quorum: {formatNumberUserReadable(totalOffchainVotes)} /{" "}
            {formatNumberUserReadable(offchainQuorum)}
            {totalOffchainVotes >= offchainQuorum ? " · Reached" : ""}
          </span>
        )}
      </div>
    );

    return (
      <Link
        href={getDaoProposalPath({
          daoId,
          pathname,
          proposalId: encodedId,
          isOffchain: true,
        })}
        className={cn(
          "text-primary bg-surface-default hover:bg-surface-contrast rounded-base relative flex w-full cursor-pointer flex-col items-center justify-between gap-3 px-3 py-3 transition-colors duration-300 lg:flex-row lg:gap-6",
          status === ProposalStatus.CANCELED && "opacity-70",
          className,
        )}
        prefetch={true}
        id={offchainProposal.id}
      >
        <div
          className={cn(
            "absolute left-0 top-1/2 h-[calc(100%-24px)] w-[2px] -translate-y-1/2",
            getStatusColorBar(status),
          )}
        />

        <div className="flex w-full flex-col items-start justify-between gap-0.5 lg:w-auto">
          <h3 className="text-primary" title={offchainProposal.title}>
            {formatProposalTitle({
              daoId,
              id: offchainProposal.id,
              title: offchainProposal.title,
              isOffchain: true,
            })}
          </h3>
          <div className="font-inter text-secondary flex flex-wrap items-center gap-2 text-[14px] font-normal not-italic leading-[20px]">
            <ProposalSourceBadge source="offchain" />
            <OffchainProposalBadge
              status={offchainStatus}
              winner={offchainWinner}
            />
            <BulletDivider />
            <p>{timeText}</p>
            <BulletDivider />
            <span>
              By{" "}
              <EnsAvatar
                address={offchainProposal.author as Address}
                showAvatar={false}
                nameClassName="text-secondary"
              />
            </span>
          </div>
        </div>

        {isBasic ? (
          <div className="flex w-full shrink-0 flex-col items-center gap-1 lg:w-[220px]">
            <div className="font-inter text-secondary flex w-full items-center justify-between gap-2 text-[14px] font-normal not-italic leading-5">
              <p className="whitespace-nowrap">
                {totalOffchainVotes > 0
                  ? `${formatNumberUserReadable(totalOffchainVotes)} votes`
                  : "No votes yet"}
              </p>
              <div className="flex items-center justify-center gap-2">
                <div className="flex items-center justify-center gap-2">
                  <CheckCircle2 className="text-success size-4" />
                  <p>{offchainForPercentage.toFixed(0)}%</p>
                </div>
                <div className="flex items-center justify-center gap-2">
                  <XCircle className="text-error size-4" />
                  <p>{offchainAgainstPercentage.toFixed(0)}%</p>
                </div>
              </div>
            </div>

            <ProposalQuorumProgress
              segments={[
                {
                  key: "for",
                  percentage: offchainForPercentage,
                  value: offchainForVotes,
                  className: "bg-success",
                },
                {
                  key: "against",
                  percentage: offchainAgainstPercentage,
                  value: offchainAgainstVotes,
                  className: "bg-error",
                },
                {
                  key: "abstain",
                  percentage: offchainAbstainPercentage,
                  value: offchainAbstainVotes,
                  className: "bg-secondary",
                },
              ]}
              quorumPercentage={
                hasOffchainQuorumMarker ? offchainQuorumPercentage : 100
              }
              quorumLabel={`Quorum: ${formatNumberUserReadable(offchainQuorum)}`}
              quorumMarkerLabel="Snapshot quorum marker"
              tooltipContent={offchainBarTooltip}
            />
          </div>
        ) : (
          <div className="font-inter text-secondary flex w-full shrink-0 flex-col items-end justify-center not-italic lg:w-[220px]">
            <p className="whitespace-nowrap text-[14px] font-normal leading-5">
              {totalOffchainVotes > 0
                ? `${formatNumberUserReadable(totalOffchainVotes)} votes`
                : "No votes yet"}
            </p>
            {leadingChoice ? (
              <p className="whitespace-nowrap text-xs font-medium leading-4">
                Leading: {leadingChoice.label} ·{" "}
                {leadingChoice.percentage.toFixed(0)}%
              </p>
            ) : null}
          </div>
        )}
      </Link>
    );
  }

  const quorumPercentage = proposal!.votes.total
    ? (Number(proposal!.quorum) / Number(proposal!.votes.total)) * 100
    : 0;

  // Vote progress only applies once voting has started
  const hasVotingStarted = proposal!.state !== ProposalState.WAITING_TO_START;

  const forVotesNum = Number(proposal!.votes.for);
  const againstVotesNum = Number(proposal!.votes.against);
  const abstainVotesNum = Number(proposal!.votes.abstain);
  const quorumNum = Number(proposal!.quorum);
  // Quorum counts For + Abstain, mirroring the proposal detail calculation
  const countedVotesNum = forVotesNum + abstainVotesNum;

  const onchainBarTooltip = (
    <div className="flex flex-col gap-0.5 text-xs">
      <span>
        For: {formatNumberUserReadable(forVotesNum)} (
        {Math.round(Number(proposal!.votes.forPercentage))}%)
      </span>
      <span>
        Against: {formatNumberUserReadable(againstVotesNum)} (
        {Math.round(Number(proposal!.votes.againstPercentage))}%)
      </span>
      <span>
        Abstain: {formatNumberUserReadable(abstainVotesNum)} (
        {Math.round(Number(proposal!.votes.abstainPercentage))}%)
      </span>
      <span>
        Quorum: {formatNumberUserReadable(countedVotesNum)} /{" "}
        {formatNumberUserReadable(quorumNum)}
        {countedVotesNum >= quorumNum ? " · Reached" : ""}
      </span>
    </div>
  );

  return (
    <Link
      href={getDaoProposalPath({
        daoId,
        pathname,
        proposalId: proposal!.id,
      })}
      className={cn(
        "text-primary bg-surface-default hover:bg-surface-contrast rounded-base relative flex w-full cursor-pointer flex-col items-center justify-between gap-3 px-3 py-3 transition-colors duration-300 lg:flex-row lg:gap-6",
        proposal!.status === ProposalStatus.CANCELED && "opacity-70",
        className,
      )}
      prefetch={true}
      id={proposal!.id}
    >
      <div
        className={cn(
          "absolute left-0 top-1/2 h-[calc(100%-24px)] w-[2px] -translate-y-1/2",
          getStatusColorBar(proposal!.status),
        )}
      />

      <div className="flex w-full flex-col items-start justify-between gap-0.5 lg:w-auto">
        <h3
          className="text-primary flex flex-wrap items-center gap-1.5"
          title={proposal!.title}
        >
          {formatProposalTitle({
            daoId,
            id: proposal!.id,
            title: proposal!.title,
            isOffchain: false,
          })}
          <CalldataReviewedBadge
            daoId={daoId}
            proposalId={proposal!.id}
            title={proposal!.title}
          />
        </h3>
        <div className="font-inter text-secondary flex flex-wrap items-center gap-2 text-[14px] font-normal not-italic leading-[20px]">
          <ProposalSourceBadge source="onchain" />
          <p className={getTextStatusColor(proposal!.status)}>
            {getStatusText(proposal!.status)}
          </p>
          <BulletDivider />
          <p>{proposal!.timeText}</p>
          <BulletDivider />
          <span>
            By{" "}
            <EnsAvatar
              address={proposal!.proposer as Address}
              showAvatar={false}
              nameClassName="text-secondary"
            />
          </span>
          <ProposalVoterBadge
            address={address ?? ""}
            daoId={daoId}
            proposalId={proposal!.id}
            decimals={decimals}
          />
        </div>
      </div>

      {hasVotingStarted ? (
        <div className="flex w-full shrink-0 flex-col items-center gap-1 lg:w-[220px]">
          <div className="font-inter text-secondary flex w-full items-center justify-between gap-2 text-[14px] font-normal not-italic leading-5">
            <p>
              {`${formatNumberUserReadable(Number(proposal!.votes.total))} votes`}
            </p>
            <div className="flex items-center justify-center gap-2">
              <div className="flex items-center justify-center gap-2">
                <CheckCircle2 className="text-success size-4" />
                <p>{Math.round(Number(proposal!.votes.forPercentage))}%</p>
              </div>
              <div className="flex items-center justify-center gap-2">
                <XCircle className="text-error size-4" />
                <p>{Math.round(Number(proposal!.votes.againstPercentage))}%</p>
              </div>
            </div>
          </div>
          <ProposalQuorumProgress
            segments={[
              {
                key: "for",
                percentage: proposal!.votes.forPercentage,
                value: forVotesNum,
                className: "bg-success",
              },
              {
                key: "against",
                percentage: proposal!.votes.againstPercentage,
                value: againstVotesNum,
                className: "bg-error",
              },
              {
                key: "abstain",
                percentage: proposal!.votes.abstainPercentage,
                value: abstainVotesNum,
                className: "bg-secondary",
              },
            ]}
            quorumPercentage={quorumPercentage}
            quorumLabel={`Quorum: ${formatNumberUserReadable(Number(proposal!.quorum))}`}
            quorumMarkerLabel="Governor quorum marker"
            tooltipContent={onchainBarTooltip}
          />
        </div>
      ) : (
        <div className="flex w-full shrink-0 items-center justify-end lg:w-[220px]">
          <p className="font-inter text-secondary text-[14px] font-normal not-italic leading-5">
            Waiting to start
          </p>
        </div>
      )}
    </Link>
  );
};
