from __future__ import annotations
from typing import Annotated, Literal, Union
from pydantic import BaseModel, ConfigDict, Field


class DraftField(BaseModel):
    key: str
    label: str
    value: str


class DraftCard(BaseModel):
    section: str
    title: str
    confidence: Literal["high", "review"]
    fields: list[DraftField]
    accepted: bool


class Checkpoint(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str
    parent_id: str | None = Field(None, alias="parentId")
    label: str
    detail: str
    kind: Literal["agent", "edit", "accept"]
    created_at: str = Field(alias="createdAt")
    compacted: bool

    def model_dump_json(self, **kw):
        kw.setdefault("by_alias", True)
        return super().model_dump_json(**kw)


class ContextUsage(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    live_tokens: int = Field(alias="liveTokens")
    window_tokens: int = Field(alias="windowTokens")
    active_pct: float = Field(alias="activePct")
    compacted_pct: float = Field(alias="compactedPct")
    auto_compact: bool = Field(alias="autoCompact")

    def model_dump_json(self, **kw):
        kw.setdefault("by_alias", True)
        return super().model_dump_json(**kw)


# ── Discriminated-union events ────────────────────────────────────────────────

class MessageDeltaEvent(BaseModel):
    type: Literal["message.delta"]
    text: str


class CardDraftEvent(BaseModel):
    type: Literal["card.draft"]
    card: DraftCard


class CardUpdatedEvent(BaseModel):
    type: Literal["card.updated"]
    section: str
    card: DraftCard


class CheckpointCreatedEvent(BaseModel):
    type: Literal["checkpoint.created"]
    checkpoint: Checkpoint


class ContextUsageEvent(BaseModel):
    type: Literal["context.usage"]
    usage: ContextUsage


class StateCompactedEvent(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    type: Literal["state.compacted"]
    removed_checkpoint_ids: list[str] = Field(alias="removedCheckpointIds")
    summary_id: str = Field(alias="summaryId")


class ApprovalStageStatus(BaseModel):
    name: str
    state: str


class ApprovalsRoutedEvent(BaseModel):
    type: Literal["approvals.routed"]
    stages: list[ApprovalStageStatus]


class InterruptEvent(BaseModel):
    type: Literal["interrupt"]
    reason: Literal["await_review"]
    section: str | None = None


class ErrorEvent(BaseModel):
    type: Literal["error"]
    message: str


class DoneEvent(BaseModel):
    type: Literal["done"]


AgentEvent = Annotated[
    Union[
        MessageDeltaEvent,
        CardDraftEvent,
        CardUpdatedEvent,
        CheckpointCreatedEvent,
        ContextUsageEvent,
        StateCompactedEvent,
        ApprovalsRoutedEvent,
        InterruptEvent,
        ErrorEvent,
        DoneEvent,
    ],
    Field(discriminator="type"),
]
