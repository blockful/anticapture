"use client";

import {
  FileText,
  ExternalLink,
  CheckCircle2,
  ArrowLeftRight,
  Inbox,
  HeartHandshake,
  Clock,
} from "lucide-react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import type { Address } from "viem";
import { formatUnits, isAddressEqual, zeroAddress } from "viem";

import {
  type FeedItem,
  type FeedRelevance,
  type FeedEventType,
  type FeedVoteMetadata,
  type FeedProposalMetadata,
  type FeedProposalExtendedMetadata,
  type FeedTransferMetadata,
  type FeedDelegationMetadata,
} from "@anticapture/client";
import { CopyAndPasteButton } from "@/shared/components/buttons/CopyAndPasteButton";
import { EnsAvatar } from "@/shared/components/design-system/avatars/ens-avatar/EnsAvatar";
import { BadgeStatus } from "@/shared/components/design-system/badges";
import { DividerDefault } from "@/shared/components/design-system/divider/DividerDefault";
import { BulletDivider } from "@/shared/components/design-system/section";
import daoConfig from "@/shared/dao-config";
import type { DaoIdEnum } from "@/shared/types/daos";
import type { EntityType } from "@/shared/types/entities";
import { cn } from "@/shared/utils/cn";
import { formatNumberUserReadable } from "@/shared/utils/formatNumberUserReadable";
import { formatProposalTitle } from "@/shared/utils/formatProposalTitle";
import { getDaoProposalPath } from "@/shared/utils/whitelabel";

interface FeedEventItemProps {
  event: FeedItem;
  className?: string;
  isLast?: boolean;
  onRowClick?: (address: string, entityType: EntityType) => void;
}

const getBadgeIcon = (type: FeedEventType) => {
  switch (type) {
    case "VOTE":
      return Inbox;
    case "PROPOSAL":
      return FileText;
    case "TRANSFER":
      return ArrowLeftRight;
    case "DELEGATION":
      return HeartHandshake;
    case "PROPOSAL_EXTENDED":
      return Clock;
  }
};

const getBadgeVariant = (relevance: FeedRelevance) => {
  switch (relevance) {
    case "HIGH":
      return "error";
    case "MEDIUM":
      return "warning";
    case "LOW":
      return "success";
    default:
      return "secondary";
  }
};

const getRelevanceLabel = (relevance: FeedRelevance) => {
  switch (relevance) {
    case "HIGH":
      return "High Relevance";
    case "MEDIUM":
      return "Medium Relevance";
    case "LOW":
      return "Low Relevance";
    default:
      return "No Relevance";
  }
};

const getRelevanceColor = (relevance: FeedRelevance) => {
  switch (relevance) {
    case "HIGH":
      return "text-error";
    case "MEDIUM":
      return "text-warning";
    case "LOW":
      return "text-success";
    default:
      return "text-secondary";
  }
};

const getEventTypeLabel = (type: FeedEventType) => {
  switch (type) {
    case "VOTE":
      return "Vote";
    case "PROPOSAL":
      return "Proposal Creation";
    case "TRANSFER":
      return "Transfer";
    case "DELEGATION":
      return "Delegation";
    case "PROPOSAL_EXTENDED":
      return "Proposal Extended";
  }
};

const formatTime = (timestamp: number) => {
  const date = new Date(timestamp * 1000);
  return date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
};

const AddressButton = ({
  address,
  entityType,
  onRowClick,
}: {
  address: Address;
  entityType: EntityType;
  onRowClick?: (address: string, entityType: EntityType) => void;
}) => (
  <button
    data-testid="feed-address-button"
    className="group inline-flex cursor-pointer items-center gap-1.5 align-middle"
    onClick={() => onRowClick?.(address, entityType)}
  >
    <EnsAvatar
      address={address}
      showAvatar={true}
      size="xs"
      isDashed={true}
      nameClassName="text-primary font-medium group-hover:border-primary transition-colors duration-200"
    />
  </button>
);

export const FeedEventItem = ({
  event,
  className,
  isLast = false,
  onRowClick,
}: FeedEventItemProps) => {
  const { daoId } = useParams<{ daoId: DaoIdEnum }>();
  const pathname = usePathname();
  const config = daoConfig[daoId.toUpperCase() as DaoIdEnum];

  const BadgeIcon = getBadgeIcon(event.type);
  const badgeVariant = getBadgeVariant(event.relevance);

  const formatAmount = (amount: bigint | string) => {
    const asBigint = typeof amount === "bigint" ? amount : BigInt(amount);
    const value = formatUnits(asBigint, config.decimals);
    return formatNumberUserReadable(Number(value));
  };

  const tokenSymbol = config?.name ?? daoId.toUpperCase();

  const baseExplorerUrl =
    config?.daoOverview?.chain?.blockExplorers?.default?.url ??
    "https://etherscan.io";
  const explorerUrl = `${baseExplorerUrl}/tx/${event.txHash}`;

  const renderEventContent = () => {
    switch (event.type) {
      case "VOTE": {
        const voteMetadata = event.metadata as FeedVoteMetadata | null;
        if (!voteMetadata) return null;
        const voterAddress = voteMetadata.voter as Address;
        return (
          <div className="leading-relaxed">
            <AddressButton
              address={voterAddress}
              entityType="delegate"
              onRowClick={onRowClick}
            />{" "}
            <CopyAndPasteButton
              textToCopy={voterAddress}
              className="text-secondary hover:text-primary inline-flex p-1 align-middle transition-colors"
              iconSize="md"
            />{" "}
            <span className="text-secondary">
              (
              <span className="text-primary">
                {formatAmount(voteMetadata.votingPower)} {tokenSymbol}
              </span>{" "}
              voting power)
            </span>{" "}
            <span className="text-secondary">voted</span>{" "}
            <span
              className={cn(
                voteMetadata.support === 1
                  ? "text-success"
                  : voteMetadata.support === 0
                    ? "text-error"
                    : "text-warning",
              )}
            >
              <CheckCircle2 className="inline size-4 align-middle" />{" "}
              <span className="font-medium capitalize">
                {voteMetadata.support === 1
                  ? "Yes"
                  : voteMetadata.support === 0
                    ? "No"
                    : "Abstain"}
              </span>{" "}
            </span>
            <span className="text-secondary">on proposal</span>{" "}
            <Link
              href={
                config?.governancePage
                  ? getDaoProposalPath({
                      daoId: daoId.toUpperCase() as DaoIdEnum,
                      pathname,
                      proposalId: voteMetadata.proposalId,
                    })
                  : `${config?.daoOverview?.govPlatform?.url ?? ""}${voteMetadata.proposalId}`
              }
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary hover:text-link font-medium transition-colors"
            >
              {voteMetadata.title ||
                (voteMetadata.proposalId.length > 10
                  ? `${voteMetadata.proposalId.slice(0, 6)}...${voteMetadata.proposalId.slice(-4)}`
                  : voteMetadata.proposalId)}
            </Link>{" "}
            <a
              href={explorerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-secondary hover:text-primary inline-flex align-middle transition-colors"
            >
              <ExternalLink className="size-3.5" />
            </a>
          </div>
        );
      }

      case "PROPOSAL": {
        const proposalMetadata = event.metadata as FeedProposalMetadata | null;
        if (!proposalMetadata) return null;
        const proposerAddress = proposalMetadata.proposer as Address;
        return (
          <div className="leading-relaxed">
            <AddressButton
              address={proposerAddress}
              entityType="delegate"
              onRowClick={onRowClick}
            />{" "}
            <CopyAndPasteButton
              textToCopy={proposerAddress}
              className="text-secondary hover:text-primary inline-flex p-1 align-middle transition-colors"
              iconSize="md"
            />{" "}
            <span className="text-secondary">
              (
              <span className="text-primary">
                {formatAmount(proposalMetadata.votingPower)} {tokenSymbol}
              </span>{" "}
              voting power)
            </span>{" "}
            <span className="text-secondary">created the proposal</span>{" "}
            <Link
              href={
                config?.governancePage
                  ? getDaoProposalPath({
                      daoId: daoId.toUpperCase() as DaoIdEnum,
                      pathname,
                      proposalId: proposalMetadata.id,
                    })
                  : `${config?.daoOverview?.govPlatform?.url ?? ""}${proposalMetadata.id}`
              }
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary hover:text-link font-medium transition-colors"
            >
              {formatProposalTitle({
                daoId,
                id: proposalMetadata.id,
                title: proposalMetadata.title,
                isOffchain: false,
              })}
            </Link>{" "}
            <a
              href={explorerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-secondary hover:text-primary inline-flex align-middle transition-colors"
            >
              <ExternalLink className="size-3.5" />
            </a>
          </div>
        );
      }

      case "PROPOSAL_EXTENDED": {
        const proposalExtendedMetadata =
          event.metadata as FeedProposalExtendedMetadata | null;
        if (!proposalExtendedMetadata) return null;
        return (
          <div className="leading-relaxed">
            <span className="text-secondary">
              Proposal{" "}
              <Link
                href={
                  config?.governancePage
                    ? getDaoProposalPath({
                        daoId: daoId.toUpperCase() as DaoIdEnum,
                        pathname,
                        proposalId: proposalExtendedMetadata.id,
                      })
                    : `${config?.daoOverview?.govPlatform?.url ?? ""}${proposalExtendedMetadata.id}`
                }
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:text-link font-medium transition-colors"
              >
                {formatProposalTitle({
                  daoId,
                  id: proposalExtendedMetadata.id,
                  title: proposalExtendedMetadata.title,
                  isOffchain: false,
                })}
              </Link>{" "}
              extended to{" "}
              {formatTime(Number(proposalExtendedMetadata.endTimestamp))}
            </span>{" "}
            <a
              href={explorerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-secondary hover:text-primary inline-flex align-middle transition-colors"
            >
              <ExternalLink className="size-3.5" />
            </a>
          </div>
        );
      }

      case "TRANSFER": {
        const transferMetadata = event.metadata as FeedTransferMetadata | null;
        if (!transferMetadata) return null;
        const fromAddress = transferMetadata.from as Address;
        const toAddress = transferMetadata.to as Address;
        return (
          <div className="leading-relaxed">
            <AddressButton
              address={fromAddress}
              entityType="tokenHolder"
              onRowClick={onRowClick}
            />{" "}
            <CopyAndPasteButton
              textToCopy={fromAddress}
              className="text-secondary hover:text-primary inline-flex p-1 align-middle transition-colors"
              iconSize="md"
            />{" "}
            <span className="text-secondary">transferred</span>{" "}
            <span className="text-primary font-medium">
              {formatAmount(transferMetadata.amount)} {tokenSymbol}
            </span>{" "}
            <span className="text-secondary">to</span>{" "}
            <AddressButton
              address={toAddress}
              entityType="tokenHolder"
              onRowClick={onRowClick}
            />{" "}
            <CopyAndPasteButton
              textToCopy={toAddress}
              className="text-secondary hover:text-primary inline-flex p-1 align-middle transition-colors"
              iconSize="md"
            />
            <a
              href={explorerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-secondary hover:text-primary inline-flex align-middle transition-colors"
            >
              <ExternalLink className="size-3.5" />
            </a>
          </div>
        );
      }

      case "DELEGATION": {
        const delegationMetadata =
          event.metadata as FeedDelegationMetadata | null;
        if (!delegationMetadata) return null;
        const delegatorAddress = delegationMetadata.delegator as Address;
        const delegateAddress = delegationMetadata.delegate as Address;
        const previousDelegateAddress =
          delegationMetadata.previousDelegate as Address | null;
        const hasRedelegation =
          previousDelegateAddress !== null &&
          !isAddressEqual(previousDelegateAddress, zeroAddress) &&
          !isAddressEqual(previousDelegateAddress, delegatorAddress);

        return (
          <div className="leading-relaxed">
            <AddressButton
              address={delegatorAddress}
              entityType="tokenHolder"
              onRowClick={onRowClick}
            />{" "}
            <CopyAndPasteButton
              textToCopy={delegatorAddress}
              className="text-secondary hover:text-primary inline-flex p-1 align-middle transition-colors"
              iconSize="md"
            />{" "}
            <span className="text-secondary">
              {hasRedelegation ? "redelegated" : "delegated"}
            </span>{" "}
            <span className="text-success font-medium">
              {formatAmount(delegationMetadata.amount)} {tokenSymbol}
            </span>{" "}
            {hasRedelegation && (
              <>
                <span className="text-secondary">from</span>{" "}
                <AddressButton
                  address={previousDelegateAddress!}
                  entityType="delegate"
                  onRowClick={onRowClick}
                />{" "}
                <CopyAndPasteButton
                  textToCopy={previousDelegateAddress!}
                  className="text-secondary hover:text-primary inline-flex p-1 align-middle transition-colors"
                  iconSize="md"
                />{" "}
              </>
            )}
            <span className="text-secondary">to</span>{" "}
            <AddressButton
              address={delegateAddress}
              entityType="delegate"
              onRowClick={onRowClick}
            />{" "}
            <CopyAndPasteButton
              textToCopy={delegateAddress}
              className="text-secondary hover:text-primary inline-flex p-1 align-middle transition-colors"
              iconSize="md"
            />{" "}
            <a
              href={explorerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-secondary hover:text-primary inline-flex align-middle transition-colors"
            >
              <Link
                href={explorerUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink className="size-3.5" />
              </Link>
            </a>
          </div>
        );
      }
    }
  };

  return (
    <div className={cn("ml-5 flex items-stretch gap-4", className)}>
      {/* Badge and Connector */}
      <div className="flex flex-col items-center">
        <BadgeStatus
          variant={badgeVariant}
          icon={BadgeIcon}
          className="size-6 shrink-0"
          iconVariant={badgeVariant}
        />
        {!isLast && (
          <div className="mt-1 flex w-6 flex-1 justify-center">
            <DividerDefault isVertical className="h-14/15" />
          </div>
        )}
      </div>

      {/* Content */}
      <div
        className={cn(
          "flex min-w-0 flex-1 flex-col gap-1",
          isLast ? "pb-6" : "pb-8",
        )}
      >
        {/* Main action line */}
        <div className="text-sm">{renderEventContent()}</div>

        {/* Metadata line */}
        <div className="flex items-center gap-1.5 text-xs">
          <span
            className={cn("font-medium", getRelevanceColor(event.relevance))}
          >
            {getRelevanceLabel(event.relevance)}
          </span>
          <BulletDivider></BulletDivider>
          <span className="text-secondary">
            {getEventTypeLabel(event.type)}
          </span>
          <BulletDivider></BulletDivider>
          <span className="text-secondary">
            {formatTime(Number(event.timestamp))}
          </span>
        </div>
      </div>
    </div>
  );
};
