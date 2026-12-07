#!/usr/bin/env python3
"""Verify ticket specifications and Section 5 execution queue integrity.

Zero-dependency Python 3 verifier for `docs/tickets/TICK-P*.md` and
`## 5. Execution Order` in `docs/project-delegation-and-concurrency.md`.
Exits 0 on pass and non-zero on any validation failure.
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass, field
from pathlib import Path
import re
import sys
from typing import Dict, List, Optional, Sequence, Set, Tuple

TICKET_ID_RE = re.compile(r"\bTICK-P\d{2}-\d{2}\b")
FILENAME_PREFIX_RE = re.compile(r"^(TICK-P\d{2}-\d{2})(?:$|[-_])")
H1_TITLE_RE = re.compile(r"^#\s+Ticket\s+(TICK-P\d{2}-\d{2})\s*:\s*(.+?)\s*$")
PRIORITY_RE = re.compile(r"\bP[0-4]\b")

REQUIRED_SECTIONS: Tuple[str, ...] = (
    "## Metadata",
    "## 1. Context & Objectives",
    "## 2. Dependencies & Execution Order",
    "## 3. Scope Boundaries & Deliverables",
    "## 4. Technical Constraints & Governance Alignment",
    "## 5. Acceptance Criteria",
    "## 6. Verification Method & Commands",
)

REQUIRED_METADATA_FIELDS: Tuple[str, ...] = (
    "Ticket ID",
    "Priority",
    "Task Plan / Design Reference",
    "Phase",
    "Milestone",
    "Stream Classification",
    "Target Branch",
)

METADATA_BULLET_BOLD_RE = re.compile(
    r"^\s*[-*]\s+\*\*([^*]+?)\*\*\s*:?\s*(.*)$"
)
METADATA_BULLET_PLAIN_RE = re.compile(r"^\s*[-*]\s+([^:]+?)\s*:\s*(.*)$")
METADATA_TABLE_ROW_RE = re.compile(r"^\s*\|\s*(.+?)\s*\|\s*(.*?)\s*\|\s*$")
TABLE_SEP_RE = re.compile(r"^:?-{2,}:?$")

SECTION_5_RE = re.compile(r"^##\s+5\.\s+Execution Order\b", re.IGNORECASE)
BATCH_HEADING_RE = re.compile(r"^###\s+Queue Batch\s+(\d+)\b", re.IGNORECASE)
WAVE_HEADING_RE = re.compile(
    r"^####\s+Wave\s+(\d+)(?:\.(\d+))?\b", re.IGNORECASE
)
CHECKBOX_BULLET_RE = re.compile(r"^\s*[-*]\s+\[[ xX]\]\s+(.*)$")
PLAIN_TICKET_BULLET_RE = re.compile(
    r"^\s*[-*]\s+(?:\*\*[^*]+\*\*\s*:?\s*)?`?(TICK-P\d{2}-\d{2})`?\b"
)

DEP_PREREQ_LABEL_RE = re.compile(
    r"^\s*(?:[-*]\s+)?(?:\*\*)?Input Prerequisites(?:\*\*)?\s*:?\s*(.*)$",
    re.IGNORECASE,
)
DEP_BLOCKS_LABEL_RE = re.compile(
    r"^\s*(?:[-*]\s+)?(?:\*\*)?Blocks(?:\*\*)?\s*:?\s*(.*)$",
    re.IGNORECASE,
)
TOP_LEVEL_BOLD_BULLET_RE = re.compile(r"^[-*]\s+\*\*([^*]+?)\*\*\s*:?")


@dataclass
class TicketInfo:
    ticket_id: str
    path: Path
    title: str
    metadata: Dict[str, str] = field(default_factory=dict)
    prereqs: List[str] = field(default_factory=list)
    blocks: List[str] = field(default_factory=list)


@dataclass
class ScheduledEntry:
    ticket_id: str
    batch: int
    wave: Optional[Tuple[int, int]]
    wave_label: Optional[str]
    line_no: int

    @property
    def wave_key(self) -> Optional[Tuple[int, int, int]]:
        if self.wave is None:
            return None
        return (self.batch, self.wave[0], self.wave[1])

    def location(self, include_wave: bool = False) -> str:
        if include_wave and self.wave_label:
            return f"Queue Batch {self.batch} / {self.wave_label} (line {self.line_no})"
        return f"Queue Batch {self.batch} (line {self.line_no})"


def _strip_md(value: str) -> str:
    cleaned = value.strip()
    if len(cleaned) >= 2 and cleaned[0] == "`" and cleaned[-1] == "`":
        cleaned = cleaned[1:-1].strip()
    if len(cleaned) >= 4 and cleaned.startswith("**") and cleaned.endswith("**"):
        cleaned = cleaned[2:-2].strip()
    return cleaned.strip("`").strip()


def _normalize_key(raw: str) -> str:
    cleaned = _strip_md(raw).rstrip(":").strip()
    return re.sub(r"\s+", " ", cleaned).lower()


def _dedupe_preserve(items: Sequence[str]) -> List[str]:
    seen: Set[str] = set()
    result: List[str] = []
    for item in items:
        if item not in seen:
            seen.add(item)
            result.append(item)
    return result


def _split_h2_sections(lines: Sequence[str]) -> Dict[str, List[str]]:
    sections: Dict[str, List[str]] = {}
    current_heading: Optional[str] = None
    for line in lines:
        stripped = line.strip()
        if stripped.startswith("## ") and not stripped.startswith("### "):
            current_heading = re.sub(r"\s+", " ", stripped)
            sections.setdefault(current_heading, [])
        elif current_heading is not None:
            sections[current_heading].append(line)
    return sections


def _parse_metadata(section_lines: Sequence[str]) -> Dict[str, str]:
    metadata: Dict[str, str] = {}
    for line in section_lines:
        stripped = line.strip()
        if not stripped:
            continue

        m = METADATA_BULLET_BOLD_RE.match(line)
        if m:
            key = _normalize_key(m.group(1))
            val = m.group(2).strip()
            metadata[key] = val
            continue

        m = METADATA_BULLET_PLAIN_RE.match(line)
        if m:
            key = _normalize_key(m.group(1))
            val = m.group(2).strip()
            metadata[key] = val
            continue

        m = METADATA_TABLE_ROW_RE.match(line)
        if m:
            col1 = _strip_md(m.group(1))
            col2 = m.group(2).strip()
            if TABLE_SEP_RE.match(col1.replace(" ", "")) or TABLE_SEP_RE.match(
                col2.replace(" ", "")
            ):
                continue
            key = _normalize_key(col1)
            if key in ("field", "attribute", "property", "key", "metadata"):
                continue
            metadata[key] = col2
    return metadata


def _parse_dependencies(
    section_lines: Sequence[str],
) -> Tuple[List[str], List[str], bool, bool]:
    prereqs: List[str] = []
    blocks: List[str] = []
    found_prereqs = False
    found_blocks = False
    mode: Optional[str] = None

    for line in section_lines:
        stripped = line.strip()
        if not stripped:
            continue

        if stripped.startswith("### "):
            heading_lower = stripped[4:].strip().lower()
            if "input prerequisites" in heading_lower:
                mode = "prereqs"
                found_prereqs = True
            elif heading_lower.startswith("blocks") or "blocks" in heading_lower:
                mode = "blocks"
                found_blocks = True
            else:
                mode = "other"
            continue

        m_pre = DEP_PREREQ_LABEL_RE.match(line)
        if m_pre:
            mode = "prereqs"
            found_prereqs = True
            prereqs.extend(TICKET_ID_RE.findall(m_pre.group(1)))
            continue

        m_blk = DEP_BLOCKS_LABEL_RE.match(line)
        if m_blk:
            mode = "blocks"
            found_blocks = True
            blocks.extend(TICKET_ID_RE.findall(m_blk.group(1)))
            continue

        if TOP_LEVEL_BOLD_BULLET_RE.match(line):
            mode = "other"
            continue

        if mode == "prereqs":
            prereqs.extend(TICKET_ID_RE.findall(line))
        elif mode == "blocks":
            blocks.extend(TICKET_ID_RE.findall(line))

    return _dedupe_preserve(prereqs), _dedupe_preserve(blocks), found_prereqs, found_blocks


def parse_ticket_file(path: Path) -> Tuple[Optional[TicketInfo], List[str]]:
    errors: List[str] = []
    text = path.read_text(encoding="utf-8")
    lines = text.splitlines()

    # 1. Validate H1 heading
    h1_id: Optional[str] = None
    h1_title = ""
    for line in lines:
        stripped = line.strip()
        if not stripped:
            continue
        if stripped.startswith("# ") and not stripped.startswith("## "):
            m = H1_TITLE_RE.match(stripped)
            if m:
                h1_id = m.group(1)
                h1_title = m.group(2).strip()
            else:
                errors.append(
                    f"{path}: H1 heading does not match '# Ticket TICK-P<NN>-<MM>: <Title>' (found: {stripped!r})"
                )
            break
    if h1_id is None and not errors:
        errors.append(
            f"{path}: missing H1 heading '# Ticket TICK-P<NN>-<MM>: <Title>'"
        )

    # 2. Validate required H2 sections
    sections = _split_h2_sections(lines)
    sections_lower = {k.lower(): v for k, v in sections.items()}
    for req in REQUIRED_SECTIONS:
        if req.lower() not in sections_lower:
            errors.append(f"{path}: missing required section '{req}'")

    # 3. Validate Metadata fields
    metadata_lines = sections_lower.get("## metadata", [])
    metadata = _parse_metadata(metadata_lines)
    for field_name in REQUIRED_METADATA_FIELDS:
        norm_key = _normalize_key(field_name)
        val = metadata.get(norm_key, "")
        if not _strip_md(val):
            errors.append(
                f"{path}: missing or empty Metadata field '{field_name}'"
            )

    meta_ticket_raw = metadata.get(_normalize_key("Ticket ID"), "")
    meta_id_matches = TICKET_ID_RE.findall(meta_ticket_raw)
    meta_ticket_id: Optional[str] = meta_id_matches[0] if meta_id_matches else None
    if meta_ticket_raw and meta_ticket_id is None:
        errors.append(
            f"{path}: Metadata 'Ticket ID' does not contain a valid TICK-P<NN>-<MM> ID (found: {meta_ticket_raw!r})"
        )

    priority_raw = metadata.get(_normalize_key("Priority"), "")
    if _strip_md(priority_raw) and not PRIORITY_RE.search(priority_raw):
        errors.append(
            f"{path}: Metadata 'Priority' must be P0-P4 (found: {priority_raw!r})"
        )

    # 4. Verify filename prefix matches Metadata Ticket ID (and H1 ID)
    fn_match = FILENAME_PREFIX_RE.match(path.stem)
    filename_id = fn_match.group(1) if fn_match else None
    if filename_id is None:
        errors.append(
            f"{path}: filename '{path.name}' does not start with a valid TICK-P<NN>-<MM> prefix"
        )

    if filename_id and meta_ticket_id and filename_id != meta_ticket_id:
        errors.append(
            f"{path}: filename prefix '{filename_id}' does not match Metadata Ticket ID '{meta_ticket_id}'"
        )

    if h1_id and meta_ticket_id and h1_id != meta_ticket_id:
        errors.append(
            f"{path}: H1 Ticket ID '{h1_id}' does not match Metadata Ticket ID '{meta_ticket_id}'"
        )

    # 5. Parse Dependencies section
    dep_lines = sections_lower.get("## 2. dependencies & execution order", [])
    prereqs, blocks, found_prereqs, found_blocks = _parse_dependencies(dep_lines)
    if "## 2. dependencies & execution order" in sections_lower:
        if not found_prereqs:
            errors.append(
                f"{path}: section '## 2. Dependencies & Execution Order' is missing 'Input Prerequisites'"
            )
        if not found_blocks:
            errors.append(
                f"{path}: section '## 2. Dependencies & Execution Order' is missing 'Blocks'"
            )

    resolved_id = meta_ticket_id or h1_id or filename_id
    if resolved_id is None:
        return None, errors

    return (
        TicketInfo(
            ticket_id=resolved_id,
            path=path,
            title=h1_title,
            metadata=metadata,
            prereqs=prereqs,
            blocks=blocks,
        ),
        errors,
    )


def parse_tickets_dir(
    tickets_dir: Path,
) -> Tuple[Dict[str, TicketInfo], List[str]]:
    errors: List[str] = []
    tickets: Dict[str, TicketInfo] = {}

    if not tickets_dir.exists() or not tickets_dir.is_dir():
        errors.append(f"Tickets directory not found: {tickets_dir}")
        return tickets, errors

    ticket_files = sorted(tickets_dir.glob("TICK-P*.md"))
    if not ticket_files:
        errors.append(f"No ticket files matching 'TICK-P*.md' found in {tickets_dir}")
        return tickets, errors

    for path in ticket_files:
        info, file_errors = parse_ticket_file(path)
        errors.extend(file_errors)
        if info is None:
            continue
        if info.ticket_id in tickets:
            errors.append(
                f"Duplicate ticket file for {info.ticket_id}: {tickets[info.ticket_id].path} and {path}"
            )
        else:
            tickets[info.ticket_id] = info

    return tickets, errors


def parse_execution_order(
    delegation_doc: Path,
) -> Tuple[List[ScheduledEntry], List[str]]:
    errors: List[str] = []
    entries: List[ScheduledEntry] = []

    if not delegation_doc.exists() or not delegation_doc.is_file():
        errors.append(f"Delegation document not found: {delegation_doc}")
        return entries, errors

    lines = delegation_doc.read_text(encoding="utf-8").splitlines()

    in_section_5 = False
    found_section_5 = False
    current_batch: Optional[int] = None
    current_wave: Optional[Tuple[int, int]] = None
    current_wave_label: Optional[str] = None

    for idx, line in enumerate(lines, start=1):
        stripped = line.strip()

        if not in_section_5:
            if SECTION_5_RE.match(stripped):
                in_section_5 = True
                found_section_5 = True
            continue

        # Stop at the next level-2 heading
        if stripped.startswith("## ") and not stripped.startswith("### "):
            break

        m_batch = BATCH_HEADING_RE.match(stripped)
        if m_batch:
            current_batch = int(m_batch.group(1))
            current_wave = None
            current_wave_label = None
            continue

        m_wave = WAVE_HEADING_RE.match(stripped)
        if m_wave:
            major = int(m_wave.group(1))
            minor = int(m_wave.group(2)) if m_wave.group(2) is not None else 0
            current_wave = (major, minor)
            current_wave_label = (
                f"Wave {major}.{minor}"
                if m_wave.group(2) is not None
                else f"Wave {major}"
            )
            if current_batch is None:
                errors.append(
                    f"{delegation_doc}:{idx}: {current_wave_label} appears before any '### Queue Batch N' heading"
                )
            continue

        ticket_id: Optional[str] = None
        m_cb = CHECKBOX_BULLET_RE.match(line)
        if m_cb:
            found_ids = TICKET_ID_RE.findall(m_cb.group(1))
            if found_ids:
                ticket_id = found_ids[0]
        elif current_batch is not None:
            m_plain = PLAIN_TICKET_BULLET_RE.match(line)
            if m_plain:
                ticket_id = m_plain.group(1)

        if ticket_id is not None:
            if current_batch is None:
                errors.append(
                    f"{delegation_doc}:{idx}: ticket {ticket_id} scheduled before any '### Queue Batch N' heading"
                )
                continue
            entries.append(
                ScheduledEntry(
                    ticket_id=ticket_id,
                    batch=current_batch,
                    wave=current_wave,
                    wave_label=current_wave_label,
                    line_no=idx,
                )
            )

    if not found_section_5:
        errors.append(
            f"{delegation_doc}: missing section '## 5. Execution Order'"
        )
    elif not entries:
        errors.append(
            f"{delegation_doc}: no scheduled tickets found under '## 5. Execution Order'"
        )

    return entries, errors


def check_dag_acyclicity(tickets: Dict[str, TicketInfo]) -> List[str]:
    """Rule 0: Detect cycles in the prerequisite graph and report exact cycle paths."""
    errors: List[str] = []
    state: Dict[str, int] = {}  # 0=unvisited, 1=visiting, 2=visited
    stack: List[str] = []
    stack_pos: Dict[str, int] = {}
    reported_cycles: Set[Tuple[str, ...]] = set()

    def _canonical(cycle_nodes: Sequence[str]) -> Tuple[str, ...]:
        min_idx = min(range(len(cycle_nodes)), key=lambda i: cycle_nodes[i])
        return tuple(cycle_nodes[min_idx:]) + tuple(cycle_nodes[:min_idx])

    def dfs(node: str) -> None:
        state[node] = 1
        stack_pos[node] = len(stack)
        stack.append(node)

        for prereq in tickets[node].prereqs:
            if prereq not in tickets:
                continue
            p_state = state.get(prereq, 0)
            if p_state == 1:
                cycle_slice = stack[stack_pos[prereq] :]
                canon = _canonical(cycle_slice)
                if canon not in reported_cycles:
                    reported_cycles.add(canon)
                    cycle_path = " -> ".join(list(cycle_slice) + [prereq])
                    errors.append(
                        f"[Rule 0: Cycle] Dependency cycle detected: {cycle_path}"
                    )
            elif p_state == 0:
                dfs(prereq)

        stack.pop()
        stack_pos.pop(node, None)
        state[node] = 2

    for tid in sorted(tickets.keys()):
        if state.get(tid, 0) == 0:
            dfs(tid)

    return errors


def check_backlog_completeness(
    tickets: Dict[str, TicketInfo],
    entries: Sequence[ScheduledEntry],
) -> Tuple[Dict[str, ScheduledEntry], List[str]]:
    """Rule 1: 100% backlog completeness, zero duplicates, zero phantom IDs."""
    errors: List[str] = []
    scheduled_map: Dict[str, ScheduledEntry] = {}
    occurrences: Dict[str, List[ScheduledEntry]] = {}

    for entry in entries:
        occurrences.setdefault(entry.ticket_id, []).append(entry)
        if entry.ticket_id not in scheduled_map:
            scheduled_map[entry.ticket_id] = entry

    # Duplicates in Section 5
    for tid in sorted(occurrences.keys()):
        occ = occurrences[tid]
        if len(occ) > 1:
            locs = ", ".join(e.location(include_wave=True) for e in occ)
            errors.append(
                f"[Rule 1: Duplicate] Ticket {tid} appears {len(occ)} times in Section 5: {locs}"
            )

    file_ids = set(tickets.keys())
    scheduled_ids = set(scheduled_map.keys())

    # Missing from Section 5
    for tid in sorted(file_ids - scheduled_ids):
        errors.append(
            f"[Rule 1: Missing] Ticket {tid} ({tickets[tid].path.name}) is missing from Section 5"
        )

    # Phantom IDs in Section 5
    for tid in sorted(scheduled_ids - file_ids):
        entry = scheduled_map[tid]
        errors.append(
            f"[Rule 1: Phantom] Ticket {tid} scheduled at {entry.location(include_wave=True)} has no ticket file"
        )

    # Phantom IDs in ticket Prerequisites / Blocks
    for tid in sorted(tickets.keys()):
        info = tickets[tid]
        for prereq in info.prereqs:
            if prereq not in file_ids:
                errors.append(
                    f"[Rule 1: Phantom] Ticket {tid} lists unknown prerequisite {prereq} (no ticket file)"
                )
        for blocked in info.blocks:
            if blocked not in file_ids:
                errors.append(
                    f"[Rule 1: Phantom] Ticket {tid} lists unknown blocked ticket {blocked} (no ticket file)"
                )

    return scheduled_map, errors


def check_topological_ordering(
    tickets: Dict[str, TicketInfo],
    scheduled_map: Dict[str, ScheduledEntry],
    by_wave: bool,
    strict: bool,
) -> List[str]:
    """Rule 2: Topological ordering by batch (and wave when --by-wave is set)."""
    errors: List[str] = []

    if by_wave:
        for tid in sorted(scheduled_map.keys()):
            entry = scheduled_map[tid]
            if entry.wave is None:
                errors.append(
                    f"[Rule 2: Missing Wave] Ticket {tid} in Queue Batch {entry.batch} "
                    f"(line {entry.line_no}) has no '#### Wave N.M' heading"
                )

    for tid in sorted(tickets.keys()):
        if tid not in scheduled_map:
            continue
        t_entry = scheduled_map[tid]
        for prereq in tickets[tid].prereqs:
            if prereq not in scheduled_map:
                continue
            p_entry = scheduled_map[prereq]

            if p_entry.batch > t_entry.batch:
                errors.append(
                    f"[Rule 2: Batch Order] Ticket {tid} ({t_entry.location()}) depends on "
                    f"{prereq} scheduled in later {p_entry.location()}"
                )
                continue

            if strict and not by_wave and p_entry.batch == t_entry.batch:
                errors.append(
                    f"[Rule 2: Strict Batch] Ticket {tid} ({t_entry.location()}) shares "
                    f"Queue Batch {t_entry.batch} with prerequisite {prereq}"
                )
                continue

            if by_wave and p_entry.wave_key is not None and t_entry.wave_key is not None:
                if p_entry.wave_key > t_entry.wave_key:
                    errors.append(
                        f"[Rule 2: Wave Order] Ticket {tid} ({t_entry.location(include_wave=True)}) "
                        f"depends on {prereq} scheduled in later {p_entry.location(include_wave=True)}"
                    )
                elif strict and p_entry.wave_key == t_entry.wave_key:
                    errors.append(
                        f"[Rule 2: Strict Wave] Ticket {tid} ({t_entry.location(include_wave=True)}) "
                        f"shares {t_entry.wave_label} with prerequisite {prereq}"
                    )

    return errors


def check_deadlock_free_simulation(
    tickets: Dict[str, TicketInfo],
    scheduled_map: Dict[str, ScheduledEntry],
    by_wave: bool,
    strict: bool,
) -> List[str]:
    """Rule 3: Simulate execution step-by-step and verify 100% completion with zero stalls."""
    errors: List[str] = []

    groups: Dict[Tuple[int, ...], List[str]] = {}
    group_labels: Dict[Tuple[int, ...], str] = {}

    for tid in sorted(scheduled_map.keys()):
        if tid not in tickets:
            continue
        entry = scheduled_map[tid]
        if by_wave:
            w_major, w_minor = entry.wave if entry.wave is not None else (-1, -1)
            key: Tuple[int, ...] = (entry.batch, w_major, w_minor)
            label = (
                f"Queue Batch {entry.batch} / {entry.wave_label}"
                if entry.wave_label
                else f"Queue Batch {entry.batch} / <no wave>"
            )
        else:
            key = (entry.batch,)
            label = f"Queue Batch {entry.batch}"
        groups.setdefault(key, []).append(tid)
        group_labels[key] = label

    completed: Set[str] = set()

    for key in sorted(groups.keys()):
        label = group_labels[key]
        group_tids = sorted(groups[key])

        if strict:
            runnable: List[str] = []
            stalled: List[Tuple[str, List[str]]] = []
            for tid in group_tids:
                unmet = [
                    p for p in tickets[tid].prereqs if p in tickets and p not in completed
                ]
                if unmet:
                    stalled.append((tid, unmet))
                else:
                    runnable.append(tid)
            completed.update(runnable)
            for tid, unmet in stalled:
                errors.append(
                    f"[Rule 3: Stall] Simulation stalled at {label}: {tid} waiting on {', '.join(unmet)}"
                )
        else:
            pending = set(group_tids)
            while pending:
                progressed = sorted(
                    tid
                    for tid in pending
                    if all(
                        p in completed
                        for p in tickets[tid].prereqs
                        if p in tickets
                    )
                )
                if not progressed:
                    break
                completed.update(progressed)
                pending.difference_update(progressed)
            for tid in sorted(pending):
                unmet = [
                    p for p in tickets[tid].prereqs if p in tickets and p not in completed
                ]
                errors.append(
                    f"[Rule 3: Stall] Simulation stalled at {label}: {tid} waiting on {', '.join(unmet)}"
                )

    if len(completed) < len(tickets):
        incomplete = sorted(set(tickets.keys()) - completed)
        errors.append(
            f"[Rule 3: Incomplete] Simulation completed {len(completed)}/{len(tickets)} tickets; "
            f"uncompleted: {', '.join(incomplete)}"
        )

    return errors


def check_bidirectional_links(tickets: Dict[str, TicketInfo]) -> List[str]:
    """Verify Input Prerequisites <-> Blocks symmetry across all tickets."""
    errors: List[str] = []
    for tid in sorted(tickets.keys()):
        info = tickets[tid]
        for prereq in info.prereqs:
            if prereq in tickets and tid not in tickets[prereq].blocks:
                errors.append(
                    f"[Bidirectional] {prereq} is listed in {tid}'s Input Prerequisites, "
                    f"but {tid} is missing from {prereq}'s Blocks"
                )
        for blocked in info.blocks:
            if blocked in tickets and tid not in tickets[blocked].prereqs:
                errors.append(
                    f"[Bidirectional] {blocked} is listed in {tid}'s Blocks, "
                    f"but {tid} is missing from {blocked}'s Input Prerequisites"
                )
    return errors


def compute_critical_path(tickets: Dict[str, TicketInfo]) -> List[str]:
    """Compute the longest dependency chain in an acyclic ticket graph."""
    memo: Dict[str, List[str]] = {}

    def longest_to(tid: str) -> List[str]:
        if tid in memo:
            return memo[tid]
        known_prereqs = sorted(p for p in tickets[tid].prereqs if p in tickets)
        best_prefix: List[str] = []
        for prereq in known_prereqs:
            candidate = longest_to(prereq)
            if len(candidate) > len(best_prefix) or (
                len(candidate) == len(best_prefix) and candidate < best_prefix
            ):
                best_prefix = candidate
        path = best_prefix + [tid]
        memo[tid] = path
        return path

    best: List[str] = []
    for tid in sorted(tickets.keys()):
        candidate = longest_to(tid)
        if len(candidate) > len(best) or (
            len(candidate) == len(best) and candidate < best
        ):
            best = candidate
    return best


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description=(
            "Verify ticket specifications (docs/tickets/TICK-P*.md) and "
            "Section 5 execution order in docs/project-delegation-and-concurrency.md."
        )
    )
    parser.add_argument(
        "--by-wave",
        action="store_true",
        help="Check wave-level ordering in addition to batch-level ordering.",
    )
    parser.add_argument(
        "--strict",
        action="store_true",
        help=(
            "Disallow a ticket and its prerequisite from appearing in the same batch "
            "(or same wave when combined with --by-wave)."
        ),
    )
    parser.add_argument(
        "--check-bidirectional",
        action="store_true",
        help="Verify Input Prerequisites and Blocks links are symmetric across tickets.",
    )
    parser.add_argument(
        "--critical-path",
        action="store_true",
        help="Compute and print the longest dependency chain (critical path).",
    )
    parser.add_argument(
        "--tickets-dir",
        type=Path,
        default=Path("docs/tickets"),
        help="Path to the tickets directory (default: docs/tickets).",
    )
    parser.add_argument(
        "--delegation-doc",
        type=Path,
        default=Path("docs/project-delegation-and-concurrency.md"),
        help=(
            "Path to the delegation and concurrency document "
            "(default: docs/project-delegation-and-concurrency.md)."
        ),
    )
    return parser


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = build_arg_parser()
    args = parser.parse_args(argv)

    all_errors: List[str] = []

    tickets, ticket_errors = parse_tickets_dir(args.tickets_dir)
    all_errors.extend(ticket_errors)

    entries, doc_errors = parse_execution_order(args.delegation_doc)
    all_errors.extend(doc_errors)

    cycle_errors = check_dag_acyclicity(tickets)
    all_errors.extend(cycle_errors)

    scheduled_map, completeness_errors = check_backlog_completeness(tickets, entries)
    all_errors.extend(completeness_errors)

    topo_errors = check_topological_ordering(
        tickets, scheduled_map, by_wave=args.by_wave, strict=args.strict
    )
    all_errors.extend(topo_errors)

    sim_errors = check_deadlock_free_simulation(
        tickets, scheduled_map, by_wave=args.by_wave, strict=args.strict
    )
    all_errors.extend(sim_errors)

    if args.check_bidirectional:
        all_errors.extend(check_bidirectional_links(tickets))

    if args.critical_path:
        if cycle_errors:
            print(
                "Critical path: cannot compute because dependency cycles exist."
            )
        elif not tickets:
            print("Critical path (0 tickets): <none>")
        else:
            cp = compute_critical_path(tickets)
            print(f"Critical path ({len(cp)} tickets): {' -> '.join(cp)}")

    if all_errors:
        print(
            f"FAILED: {len(all_errors)} verification error(s) found:",
            file=sys.stderr,
        )
        for err in all_errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    mode_parts = ["batch"]
    if args.by_wave:
        mode_parts.append("wave")
    if args.strict:
        mode_parts.append("strict")
    if args.check_bidirectional:
        mode_parts.append("bidirectional")
    mode_desc = ", ".join(mode_parts)
    print(
        f"OK: verified {len(tickets)} ticket(s) and {len(entries)} scheduled queue entry/entries ({mode_desc})."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
