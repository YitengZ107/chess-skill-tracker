"""The browser submits evidence, never raw PGNs, engine output or account data."""

from datetime import datetime
from typing import Annotated, Literal, get_args
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

VERSION = "sf19-lite-6000-24000-v1"
Platform = Literal["chesscom", "lichess"]
Mode = Literal["Rapid", "Blitz", "Bullet"]
Handle = Annotated[
    str, StringConstraints(strip_whitespace=True, to_lower=True, pattern=r"^[A-Za-z0-9_-]{1,40}$")
]
Skill = Literal[
    "tactics", "calculation", "positional", "defense", "attack", "pawns", "conversion", "endgames"
]
Style = Literal["pressure", "forcing", "center", "trades", "material", "pace", "initiative"]
Phase = Literal["opening", "middlegame", "endgame"]
Motif = Literal["mateInOne", "forcedMate", "fork", "skewer", "winningCapture"]
Count = Annotated[int, Field(ge=0, le=10_000)]
Score = Annotated[int, Field(ge=0, le=100)]


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class SkillCounts(StrictModel):
    opportunities: Count
    weight: Annotated[int, Field(ge=0, le=40_000)]
    weightedPoints: Annotated[int, Field(ge=0, le=4_000_000)]

    @model_validator(mode="after")
    def bounds(self):
        if not self.opportunities <= self.weight <= 4 * self.opportunities:
            raise ValueError("Invalid decision weight")
        if self.weightedPoints > 100 * self.weight or self.weightedPoints % 20:
            raise ValueError("Invalid weighted points")
        return self


class PhaseCounts(StrictModel):
    opportunities: Count
    points: Annotated[int, Field(ge=0, le=1_000_000, multiple_of=20)]


class StyleCounts(StrictModel):
    opportunities: Count
    right: Count


class Tactic(StrictModel):
    level: Literal["easy", "intermediate", "hard", "expert"]
    points: Literal[0, 20, 60, 100]
    followed: bool


class GameAnalysis(StrictModel):
    sourceId: Annotated[str, Field(pattern=r"^[A-Za-z0-9_-]{1,64}$")]
    color: Literal["w", "b"]
    playedAt: Annotated[int, Field(ge=0, le=4_102_444_800_000)] | None
    rating: Count | None
    outcome: Literal["win", "draw", "loss"] | None
    positions: Count
    evaluations: Annotated[int, Field(ge=0, le=100_000)]
    skills: dict[Skill, SkillCounts]
    style: dict[Style, StyleCounts]
    phases: dict[Phase, dict[Skill, PhaseCounts]]
    tactics: Annotated[list[Tactic], Field(max_length=10_000)]
    multiMove: Count
    motifs: dict[Motif, Count]

    @model_validator(mode="after")
    def consistency(self):
        if self.skills.keys() != set(get_args(Skill)) or self.style.keys() != set(get_args(Style)):
            raise ValueError("All skill and style measures are required")
        if self.phases.keys() != set(get_args(Phase)) or self.positions > self.evaluations:
            raise ValueError("Invalid phase or engine counts")
        if any(item.right > item.opportunities for item in self.style.values()):
            raise ValueError("Invalid style counts")
        for skill, total in self.skills.items():
            parts = [phase[skill] for phase in self.phases.values() if skill in phase]
            if (
                sum(part.opportunities for part in parts) != total.opportunities
                or total.opportunities > self.positions
                or any(part.points > 100 * part.opportunities for part in parts)
            ):
                raise ValueError("Phase counts disagree with skill evidence")
        if (
            len(self.tactics) != self.skills["tactics"].opportunities
            or self.multiMove > len(self.tactics)
            or any(value > len(self.tactics) for value in self.motifs.values())
        ):
            raise ValueError("Invalid tactical counts")
        return self


class JobRequest(StrictModel):
    platformId: Platform
    username: Handle
    mode: Mode
    limit: Literal[30, 100, 300]


class Job(JobRequest):
    id: UUID
    updatedAt: datetime
    state: Literal["queued", "running", "completed", "cancelled", "failed"]
    total: int
    evaluated: int
    skipped: int
    message: str | None
    snapshotId: int | None


class Snapshot(JobRequest):
    version: Literal[VERSION]
    skipped: Count
    games: Annotated[list[GameAnalysis], Field(min_length=1, max_length=300)]
    scores: dict[Skill, Score | None]

    @model_validator(mode="after")
    def consistency(self):
        if len(self.games) + self.skipped > self.limit:
            raise ValueError("Too many games for this window")
        if len({game.sourceId for game in self.games}) != len(self.games):
            raise ValueError("A game can only appear once")
        if self.scores.keys() != set(get_args(Skill)):
            raise ValueError("All eight skill scores are required")
        for skill, score in self.scores.items():
            counts = [game.skills[skill].opportunities for game in self.games]
            enough = sum(counts) >= 5 and sum(n > 0 for n in counts) >= 3
            if skill == "tactics":
                enough = enough and sum(game.multiMove for game in self.games) >= 2
            if enough != (score is not None):
                raise ValueError("Score availability disagrees with evidence")
        return self


class Created(StrictModel):
    id: int


class SavedSnapshot(Snapshot):
    id: int
    savedAt: datetime
    source: Literal["browser", "server"]


class Summary(StrictModel):
    id: int
    source: Literal["browser", "server"]
    savedAt: datetime
    skipped: int
    analyzed: int
    wins: int
    draws: int
    losses: int
    rating: int | None
    positions: int
    evaluations: int
    scores: dict[Skill, Score | None]


class HistoryPage(StrictModel):
    items: list[Summary]
    next: int | None
