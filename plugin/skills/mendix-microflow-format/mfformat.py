"""Microflow layout formatter for Titan Time.

Reads layout rules from mflayout.toml and computes canvas coordinates for the
nodes of a Mendix microflow. Holds no geometry constants of its own — every
number comes from the config.

Status: scaffold. Rule 1 (horizontal spacing) is implemented. Lane assignment,
graph layering, loop recursion and parameter placement land as those rules are
defined.

Coordinates are Mendix `relativeMiddlePoint`: the CENTRE of a node. Inside a
LoopedActivity they are relative to the loop container's top-left corner.

    python mfformat.py --selftest
"""

from __future__ import annotations

import argparse
import json
import sys
import tomllib
from pathlib import Path

CONFIG_PATH = Path(__file__).with_name("mflayout.toml")


class Rules:
    """Layout rules loaded from mflayout.toml."""

    # Root of a microflow's object collection. Loop interiors extend this path.
    # Defined first so it can serve as a default argument throughout the class.
    TOP_LEVEL = "/objectCollection"
    ANNOTATION_FLOW = "Microflows$AnnotationFlow"

    def __init__(self, config: dict):
        self._cfg = config
        self.edge_gap: int = config["spacing"]["edge_gap"]
        self._sizes: dict = config["sizes"]
        self.dynamic: list[str] = self._sizes.get("dynamic", [])
        self.positioned_by_graph: list[str] = config["nodes"]["positioned_by_graph"]
        self.leave_alone: list[str] = config["nodes"]["leave_alone"]

        width = config["width"]
        self.default_width: int = width["default"]
        self.max_width: int = int(width["default"] * width["max_multiplier"])
        self.round_to: int = width["round_to"]

        params = config["parameters"]
        self.params_per_column: int = params["max_per_column"]
        self.param_stack_gap: int = params["stack_gap"]
        self.param_column_gap: int = params["column_gap"]
        self.param_clearance: int = params["clearance"]

        self.origin_x: int = config["origin"]["start_x"]
        self.origin_y: int = config["origin"]["start_y"]
        self.lane_gap: int = config["lanes"]["gap"]
        self.error_always_below: bool = config["lanes"]["error_always_below"]
        self._connections: dict = config["connections"]
        self.skip_bow: int = config["connections"]["skip_bow"]
        self._loop: dict = config["loop"]
        self.case_order: list[str] = config["branches"]["case_order"]
        self.stub_max_activities: int = config["branches"]["stub_max_activities"]
        self.stub_terminals: list[str] = config["branches"]["stub_terminals"]
        self.stub_max_activities: int = config["branches"]["stub_max_activities"]
        self.stub_terminals: list[str] = config["branches"]["stub_terminals"]
        self.docstring_sections: list[str] = config["docstring"]["sections"]

        checks = config["checks"]
        self.check_crossings: bool = checks["crossings"]
        self.integration_proximity: int = checks["integration_annotation_proximity"]
        self.integration_actions: list[str] = checks["integration"]["actions"]
        self.integration_node_types: list[str] = checks["integration"]["node_types"]

        note = config["annotation"]
        self.note_cushion: int = note["cushion"]
        self.note_max_width: int = note["max_width"]
        self.note_min_height: int = note["min_height"]
        self.note_line_height: int = note["line_height"]
        self.note_padding_x: int = note["padding_x"]
        self.note_padding_y: int = note["padding_y"]
        self.note_required: bool = note["required"]
        self.note_char_width: int = note["char_width"]
        self.note_attached_gap: int = note["attached_gap"]

        caption = config["caption"]
        self.char_width: int = caption["char_width"]
        self.caption_padding: int = caption["padding"]
        self.icon_width: int = caption["icon_width"]
        self._caption_sources: dict = caption["sources"]

    @classmethod
    def load(cls, path: Path = CONFIG_PATH) -> "Rules":
        with open(path, "rb") as fh:
            return cls(tomllib.load(fh))

    def width_of(self, node: dict) -> int:
        """Width of a node.

        Prefers the model's own `size` — it is authoritative, and loop containers
        and annotations have no fixed default. Falls back to the configured
        default for the node's type.
        """
        size = node.get("size")
        if isinstance(size, dict) and "width" in size:
            return int(size["width"])

        node_type = node.get("$Type", "")
        if node_type in self.dynamic:
            raise ValueError(
                f"{node_type} has no default width and the model supplied no size; "
                "its extent must be read from the model."
            )
        try:
            return int(self._sizes[node_type]["width"])
        except KeyError:
            raise ValueError(f"No configured width for node type {node_type!r}") from None

    # -- Rule 1 -------------------------------------------------------------
    def centre_pitch(self, left: dict, right: dict) -> int:
        """Centre-to-centre distance between two horizontally adjacent nodes.

        Rule 1 is stored as a constant EDGE gap, so the centre pitch is half of
        each node's width plus that gap. For two standard 120px activities this
        yields the stated 190px.
        """
        return self.width_of(left) // 2 + self.edge_gap + self.width_of(right) // 2

    def place_after(self, left: dict, left_x: int, right: dict) -> int:
        """Centre x for `right` when placed immediately after `left`."""
        return left_x + self.centre_pitch(left, right)

    # -- Rule 2 -------------------------------------------------------------
    def caption_of(self, node: dict) -> str | None:
        """Text Studio Pro displays on this activity, or None if underivable.

        An explicit caption wins, but ONLY when autoGenerateCaption is false —
        a stale caption string can sit alongside autoGenerateCaption = true, in
        which case Studio Pro ignores it and so do we.

        Returns None when the action type has no configured source. Callers must
        treat that as "leave at default width" rather than guessing.
        """
        if not node.get("autoGenerateCaption", True):
            explicit = (node.get("caption") or "").strip()
            if explicit:
                return explicit

        action = node.get("action")
        if not isinstance(action, dict):
            return None

        source = self._caption_sources.get(action.get("$Type", ""))
        if source is None:
            return None

        candidates = [source["path"]]
        if source.get("fallback"):
            candidates.append(source["fallback"])

        for path in candidates:
            value = action
            for segment in path.split("/"):
                if not isinstance(value, dict):
                    value = None
                    break
                value = value.get(segment)
                if value is None:
                    break
            if isinstance(value, str) and value:
                return value.rsplit(".", 1)[-1] if source["kind"] == "qualified" else value
        return None

    def target_width(self, node: dict) -> int:
        """Width this node SHOULD have under Rule 2.

        Distinct from width_of(), which reports the width a node currently has.
        Captions longer than the cap are left at max width and allowed to wrap.
        """
        if node.get("$Type") != "Microflows$ActionActivity":
            return self.width_of(node)

        caption = self.caption_of(node)
        if caption is None:
            return self.default_width

        needed = self.icon_width + self.caption_padding + len(caption) * self.char_width
        if self.round_to > 1:
            needed = -(-needed // self.round_to) * self.round_to
        return max(self.default_width, min(needed, self.max_width))

    def wraps(self, node: dict) -> bool:
        """True when the caption is too long to fit even at max width."""
        caption = self.caption_of(node)
        if caption is None:
            return False
        needed = self.icon_width + self.caption_padding + len(caption) * self.char_width
        return needed > self.max_width

    # -- Rule 3 -------------------------------------------------------------
    def height_of(self, node: dict) -> int:
        size = node.get("size")
        if isinstance(size, dict) and "height" in size:
            return int(size["height"])
        node_type = node.get("$Type", "")
        if node_type in self.dynamic:
            raise ValueError(f"{node_type} has no default height; read it from the model.")
        try:
            return int(self._sizes[node_type]["height"])
        except KeyError:
            raise ValueError(f"No configured height for node type {node_type!r}") from None

    def place_parameters(
        self, params: list[dict], start_node: dict, start_x: int, start_y: int
    ) -> list[tuple[int, int]]:
        """Centre positions for parameters stacked above the start event.

        Columns fill bottom-up to max_per_column, then overflow leftward. Every
        column shares the same set of y positions, so rows line up across
        columns regardless of how many are occupied.
        """
        if not params:
            return []

        # Canvas y grows downward, so "above" is a smaller y.
        start_top = start_y - self.height_of(start_node) // 2
        placed: list[tuple[int, int]] = []

        for index, param in enumerate(params):
            column, row = divmod(index, self.params_per_column)
            half_w = self.width_of(param) // 2
            half_h = self.height_of(param) // 2

            bottom_y = start_top - self.param_clearance - half_h
            y = bottom_y - row * (self.height_of(param) + self.param_stack_gap)
            x = start_x - column * (2 * half_w + self.param_column_gap)
            placed.append((x, y))

        return placed

    # -- Rule 4 -------------------------------------------------------------
    def _round_up(self, value: int) -> int:
        return -(-value // self.round_to) * self.round_to if self.round_to > 1 else value

    def annotation_box(self, text: str) -> tuple[int, int]:
        """(width, height) for an annotation that must show `text` in full.

        Grows rightward to max_width, then grows in height instead. Height is
        derived from how many lines the text wraps to at the chosen width, so
        the box always fits its content.
        """
        text = (text or "").strip()
        if not text:
            return self.note_max_width, self.note_min_height

        ideal = len(text) * self.note_char_width + self.note_padding_x
        width = self._round_up(min(ideal, self.note_max_width))

        chars_per_line = max(1, (width - self.note_padding_x) // self.note_char_width)
        lines = -(-len(text) // chars_per_line)
        height = self._round_up(max(self.note_min_height,
                                    lines * self.note_line_height + self.note_padding_y))
        return width, height

    def place_annotation(
        self, text: str, start_node: dict, start_x: int, start_y: int, param: dict
    ) -> tuple[int, int, int, int]:
        """Centre (x, y) and (width, height) for the flow docstring annotation.

        Vertically anchored to the BOTTOM edge of the middle parameter row, so a
        taller annotation grows upward while its baseline stays put. The row is
        computed from max_per_column, not from how many parameters exist — the
        annotation lands in the same place whether the flow takes 0 or 5.
        """
        width, height = self.annotation_box(text)

        start_top = start_y - self.height_of(start_node) // 2
        param_half_h = self.height_of(param) // 2
        param_half_w = self.width_of(param) // 2

        bottom_row_y = start_top - self.param_clearance - param_half_h
        middle_row = self.params_per_column // 2
        middle_row_y = bottom_row_y - middle_row * (self.height_of(param) + self.param_stack_gap)

        # Bottom edge pinned to the middle row's bottom edge; grow up from there.
        bottom_edge = middle_row_y + param_half_h
        y = bottom_edge - height // 2

        left_edge = start_x + param_half_w + self.note_cushion
        x = left_edge + width // 2
        return x, y, width, height

    # -- Rule 14 ------------------------------------------------------------

    def annotation_targets(self, flows: list[dict], container: str) -> dict[int, str]:
        """{annotation index in `container`: target path} from AnnotationFlows."""
        targets = {}
        for flow in flows:
            if flow.get("$Type") != self.ANNOTATION_FLOW:
                continue
            src = self._index_in(flow["origin"], container)
            if src is not None:
                targets[src] = self._ref_path(flow["destination"])
        return targets

    def absolute_frames(self, nodes: list[dict], tree: dict, container: str = TOP_LEVEL,
                        origin: tuple[int, int] = (0, 0)) -> dict[str, dict]:
        """Absolute canvas geometry for every laid-out node, keyed by its path.

        Loop children are stored relative to their container's top-left, so the
        only way to relate a top-level annotation to a target inside a loop is to
        flatten everything into one coordinate space first.
        """
        frames: dict[str, dict] = {}
        for i, place in tree["layout"].items():
            loop = tree["loops"].get(i)
            height = (loop["size"][1] if loop else self.height_of(nodes[i]))
            width = place["width"]
            ax, ay = origin[0] + place["x"], origin[1] + place["y"]
            frames[f"{container}/objects/{i}"] = {
                "x": ax, "y": ay, "width": width, "height": height,
                "container": container, "origin": origin,
            }
            if loop:
                child_origin = (ax - width // 2, ay - height // 2)
                frames.update(self.absolute_frames(
                    nodes[i]["objectCollection"]["objects"], loop["tree"],
                    self.loop_container_path(i, container), child_origin))
        return frames

    def place_attached_annotation(self, note: dict, target: dict, frames: dict,
                                  container: str, origin: tuple[int, int]) -> tuple:
        """Centre (x, y) and (w, h) for an annotation above its target.

        Returned in `container`'s coordinate space. If the target sits inside a
        nested container, the annotation is lifted above that container instead
        of overlapping it, while staying aligned with the target horizontally.
        """
        width, height = self.annotation_box(note.get("caption") or "")

        top = target["y"] - target["height"] // 2
        # Walk outwards from the target to whatever encloses it within `container`,
        # so the annotation clears the loop rather than sitting on it.
        holder = target["container"]
        while holder != container and holder != self.TOP_LEVEL:
            box = frames.get(holder[: -len("/objectCollection")])
            if box is None:
                break
            top = min(top, box["y"] - box["height"] // 2)
            holder = box["container"]

        abs_x = target["x"]
        abs_y = top - self.note_attached_gap - height // 2
        return abs_x - origin[0], abs_y - origin[1], width, height

    def annotation_role(self, node: dict, nodes: list[dict]) -> str:
        """Classify an annotation as the flow docstring or an inline note.

        Heuristic, and the weakest part of Rule 4: a flow may carry several
        annotations, and only the header one is ours to move. We treat the
        annotation sitting above the main lane and nearest the start event as the
        docstring; anything else is inline and left alone.

        Returns "docstring" or "inline".
        """
        annotations = [n for n in nodes if n.get("$Type") == "Microflows$Annotation"]
        if len(annotations) <= 1:
            return "docstring"

        start = next((n for n in nodes if n.get("$Type") == "Microflows$StartEvent"), None)
        if start is None:
            return "inline"

        sx = start["relativeMiddlePoint"]["x"]
        sy = start["relativeMiddlePoint"]["y"]

        def score(a: dict) -> tuple[int, int]:
            p = a["relativeMiddlePoint"]
            # Prefer annotations above the start event, then nearest to it.
            return (0 if p["y"] < sy else 1, abs(p["x"] - sx) + abs(p["y"] - sy))

        return "docstring" if min(annotations, key=score) is node else "inline"

    # -- Rules 5-9: the layout engine ---------------------------------------
    @staticmethod
    def _ref_path(ref: str) -> str:
        """Strip the $id(...) wrapper, leaving the raw JSON pointer."""
        return ref[len("$id("):-1] if ref.startswith("$id(") else ref

    @classmethod
    def _index_in(cls, ref: str, container: str) -> int | None:
        """Node index if `ref` is a DIRECT child of `container`, else None.

        Loop children are addressed through the containing loop, e.g.
        /objectCollection/objects/6/objectCollection/objects/0 — and crucially
        they share the microflow's single top-level `flows` array. Matching on
        the trailing integer alone would wire a loop's children into the parent
        graph, so the full prefix has to match and nothing may follow the index.
        """
        prefix = f"{container}/objects/"
        path = cls._ref_path(ref)
        if not path.startswith(prefix):
            return None
        tail = path[len(prefix):]
        return int(tail) if tail.isdigit() else None

    def build_graph(self, flows: list[dict], container: str = TOP_LEVEL) -> tuple[dict, dict]:
        """(successors, predecessors) for one container's direct children.

        `flows` is the microflow's whole flow array; edges belonging to nested
        loops are skipped. Pass a loop's own path as `container` to build that
        loop's subgraph from the same array.

        Successors are ordered non-error first, so the main lane follows the
        first normal outgoing flow (Rule 6).
        """
        succ: dict[int, list[tuple[int, bool]]] = {}
        pred: dict[int, list[int]] = {}
        ranks: dict[tuple[int, int], tuple[int, int]] = {}

        for position, flow in enumerate(flows):
            src = self._index_in(flow["origin"], container)
            dst = self._index_in(flow["destination"], container)
            if src is None or dst is None:
                continue  # belongs to a nested container, not this graph
            succ.setdefault(src, []).append((dst, bool(flow.get("isErrorHandler"))))
            pred.setdefault(dst, []).append(src)
            ranks[(src, dst)] = (self.case_rank(flow), position)

        for src in succ:
            # Rule 6: errors last. Rule 10: then by case value, then array order.
            succ[src].sort(key=lambda edge: (edge[1], ranks[(src, edge[0])]))
        return succ, pred

    # -- Rule 10 ------------------------------------------------------------
    def case_rank(self, flow: dict) -> int:
        """Ordering rank from a flow's case values.

        Lower sorts first, so the first entry in case_order keeps the main lane.
        Unlisted cases (enumeration splits) and unconditional flows rank equal
        and fall back to array order, which keeps the result stable.
        """
        for case in flow.get("caseValues") or []:
            value = case.get("value")
            if value in self.case_order:
                return self.case_order.index(value)
        return len(self.case_order)

    @staticmethod
    def loop_container_path(index: int, container: str = TOP_LEVEL) -> str:
        """Path used to address the children of the loop at `index`."""
        return f"{container}/objects/{index}/objectCollection"

    def topological_order(self, count: int, succ: dict, pred: dict) -> list[int]:
        """Kahn's algorithm. Microflows are DAGs — loops are containers, not cycles."""
        indegree = {i: len(pred.get(i, [])) for i in range(count)}
        queue = [i for i in range(count) if indegree[i] == 0]
        order: list[int] = []
        while queue:
            node = queue.pop(0)
            order.append(node)
            for dst, _ in succ.get(node, []):
                indegree[dst] -= 1
                if indegree[dst] == 0:
                    queue.append(dst)
        return order

    def assign_layers(self, order: list[int], pred: dict) -> dict[int, int]:
        """Longest-path layering, so a merge sits after its deepest predecessor."""
        layer: dict[int, int] = {}
        for node in order:
            parents = pred.get(node, [])
            layer[node] = max((layer[p] + 1 for p in parents if p in layer), default=0)
        return layer

    @staticmethod
    def _reachable_from(node: int, succ: dict) -> set[int]:
        """Every node reachable from `node`, including itself."""
        out: set[int] = set()
        stack = [node]
        while stack:
            current = stack.pop()
            if current in out:
                continue
            out.add(current)
            stack.extend(dst for dst, _ in succ.get(current, []))
        return out

    def reconvergence(self, split: int, succ: dict, order_pos: dict) -> int | None:
        """Where a split's branches come back together — its post-dominator.

        The first node (in topological order) reachable from EVERY branch. For a
        structured microflow that is the ExclusiveMerge; a branch that runs
        straight into the merge reaches it as itself, which is what we want.
        Returns None when the branches never reconverge — each ends in its own
        end event, say — and the caller then uses the enclosing region's end.
        """
        branches = [dst for dst, _ in succ.get(split, [])]
        if len(branches) < 2:
            return None
        common = set.intersection(*(self._reachable_from(b, succ) for b in branches))
        if not common:
            return None
        return min(common, key=lambda n: order_pos.get(n, len(order_pos)))

    def region_height(self, node: int, stop: int | None, succ: dict,
                      order_pos: dict, memo: dict) -> int:
        """Lanes the region from `node` up to (not including) `stop` needs.

        A chain needs one lane. Sequential splits reuse the same lanes, because
        one closes before the next opens — hence max along a chain. The branches
        of a single split are live at the same time and must not share, hence sum
        across them. That sum is what makes an outer branch expand vertically to
        hold an inner one.
        """
        if node == stop:
            return 0
        key = (node, stop)
        if key in memo:
            return memo[key]
        memo[key] = 1  # guards against a cycle a malformed graph might contain

        total, current, seen = 1, node, set()
        while current is not None and current != stop and current not in seen:
            seen.add(current)
            children = [dst for dst, _ in succ.get(current, [])]
            if len(children) > 1:
                end = self.reconvergence(current, succ, order_pos) or stop
                span = sum(self.region_height(b, end, succ, order_pos, memo)
                           for b in children)
                total = max(total, span or 1)
                current = end
            else:
                current = children[0] if children else None

        memo[key] = total
        return total

    def _assign_band(self, node: int, stop: int | None, base: int, succ: dict,
                     order_pos: dict, lane: dict, memo: dict, seen: set) -> None:
        """Walk one region, giving each branch subtree its own contiguous band."""
        current = node
        while current is not None and current != stop and current not in seen:
            seen.add(current)
            lane[current] = base
            children = succ.get(current, [])
            if len(children) > 1:
                end = self.reconvergence(current, succ, order_pos) or stop
                offset = base
                for position, (branch, is_error) in enumerate(children):
                    # Rule 6: an error handler never keeps the parent's lane,
                    # even when it is the only outgoing flow.
                    if position == 0 and is_error and self.error_always_below:
                        offset += 1
                    self._assign_band(branch, end, offset, succ, order_pos,
                                      lane, memo, seen)
                    offset += self.region_height(branch, end, succ, order_pos, memo)
                current = end
            else:
                current = children[0][0] if children else None

    def assign_lanes(self, order: list[int], succ: dict, pred: dict) -> dict[int, int]:
        """Lane per node — Rule 6 for branches, Rule 7 for merges.

        Branch subtrees are allocated contiguous bands so siblings never
        interleave; interleaved bands force their connectors to cross. Falls back
        to the older high-water-mark assignment if a graph defeats the region
        analysis, since a worse layout beats no layout.
        """
        try:
            lane = self._assign_lanes_banded(order, succ, pred)
        except Exception:  # noqa: BLE001 - any region-analysis failure falls back
            return self._assign_lanes_highwater(order, succ, pred)
        # Anything the walk never reached (an orphan with no path from a root)
        # still needs a lane; the old rule is a fine default for those.
        missing = [n for n in order if n not in lane]
        if missing:
            fallback = self._assign_lanes_highwater(order, succ, pred)
            for node in missing:
                lane[node] = fallback.get(node, 0)
        return lane

    def _assign_lanes_banded(self, order: list[int], succ: dict,
                             pred: dict) -> dict[int, int]:
        order_pos = {node: i for i, node in enumerate(order)}
        lane: dict[int, int] = {}
        memo: dict = {}
        seen: set = set()
        for node in order:
            if pred.get(node):
                continue  # not a root; the walk reaches it from one
            self._assign_band(node, None, 0, succ, order_pos, lane, memo, seen)
        return lane

    def _assign_lanes_highwater(self, order: list[int], succ: dict,
                                pred: dict) -> dict[int, int]:
        """Original assignment: next free lane at the moment a branch is visited."""
        lane: dict[int, int] = {}
        for node in order:
            parents = [p for p in pred.get(node, []) if p in lane]
            if not parents:
                lane[node] = 0
                continue

            if len(parents) > 1:
                lane[node] = min(lane[p] for p in parents)  # Rule 7
                continue

            parent = parents[0]
            siblings = succ.get(parent, [])
            position = next(i for i, (dst, _) in enumerate(siblings) if dst == node)
            is_error = siblings[position][1]

            if position == 0 and not (is_error and self.error_always_below):
                lane[node] = lane[parent]
            else:
                lane[node] = max(lane.values()) + 1
        return lane

    # -- Rule 15 --------------------------------------------------------------
    def false_targets(self, flows: list[dict], container: str = TOP_LEVEL) -> dict[int, int]:
        """{split index: destination index} for each direct child's "false" case.

        Only literal boolean `"false"` cases count — an enumeration split's
        branches are never candidates for this rule, by design (see
        mflayout.toml, [branches] Rule 15).
        """
        out: dict[int, int] = {}
        for flow in flows:
            cases = flow.get("caseValues") or []
            if not cases or cases[0].get("value") != "false":
                continue
            src = self._index_in(flow["origin"], container)
            dst = self._index_in(flow["destination"], container)
            if src is not None and dst is not None:
                out[src] = dst
        return out

    def qualifies_as_stub(self, split: int, succ: dict, pred: dict,
                          false_map: dict, nodes: list[dict]) -> list[int] | None:
        """The false branch's node chain, if it qualifies to stack straight down.

        Qualifies when it is a PRIVATE chain (every node has exactly one
        predecessor — nothing else feeds it, and nothing it feeds branches
        elsewhere), of at most `stub_max_activities` activities, that dead-ends
        in one of `stub_terminals` rather than reconverging with the split's
        other branch through a merge. Any of those failing — branches, gets fed
        from elsewhere, runs long, or reconverges — falls back to the ordinary
        lane-based layout untouched.
        """
        current = false_map.get(split)
        if current is None:
            return None
        chain: list[int] = []
        while True:
            if len(pred.get(current, [])) != 1:
                return None
            if nodes[current].get("$Type") in self.stub_terminals:
                return chain + [current]
            if len(chain) >= self.stub_max_activities:
                return None
            outs = succ.get(current, [])
            if len(outs) != 1:
                return None
            chain.append(current)
            current = outs[0][0]

    def _stub_positions(self, nodes: list[dict], split: int, chain: list[int],
                        start_x: int, start_y: int) -> dict[int, tuple[int, int]]:
        """Centres for a stub chain, stacked straight down from (start_x, start_y).

        Same vertical-spacing formula Rule 1 uses horizontally, just applied
        downward: each box sits one edge_gap below the previous box's bottom
        edge. A pure function of the split's own position, so computing it
        twice (once to reserve lane depth, once to place the nodes) always
        agrees — no state threaded between the two call sites in compute_layout.
        """
        positions: dict[int, tuple[int, int]] = {}
        y = start_y
        prev_h = self.height_of(nodes[split])
        for idx in chain:
            h = self.height_of(nodes[idx])
            y = y + prev_h // 2 + self.edge_gap + h // 2
            positions[idx] = (start_x, y)
            prev_h = h
        return positions

    def compute_layout(self, nodes: list[dict], flows: list[dict],
                       container: str = TOP_LEVEL) -> dict[int, dict]:
        """Positions and sizes for every graph node. Rules 1, 2, 5, 6, 7, 15.

        Columns are aligned on the widest node in each layer, so variable widths
        (Rule 2) do not stagger the grid.
        """
        full_succ, full_pred = self.build_graph(flows, container)

        # Only sequence-flow participants are laid out here. Parameters have
        # their own rule (Rule 3) and annotations theirs (Rule 4) — feeding them
        # through the graph gives every one of them indegree 0, so they collapse
        # onto layer 0 / lane 0 and land on top of the start event.
        eligible = {i for i, node in enumerate(nodes)
                    if node.get("$Type") in self.positioned_by_graph}

        # Rule 15 — a qualifying false branch is pulled out of the graph BEFORE
        # the eligible-set filtering below, using the unfiltered succ/pred so a
        # chain of ordinary activity types is walked correctly. Once its nodes
        # are removed from `eligible`, the split's edge into the branch simply
        # vanishes from succ/pred below — the split is left with a single live
        # successor (the true branch), so the ordinary layered-graph engine
        # never even sees a fork here. It gets no lane of its own; instead its
        # footprint is reserved directly beneath the split's own lane, below.
        false_map = self.false_targets(flows, container)
        stub_chains: dict[int, list[int]] = {}
        for i in eligible:
            if nodes[i].get("$Type") != "Microflows$ExclusiveSplit":
                continue
            chain = self.qualifies_as_stub(i, full_succ, full_pred, false_map, nodes)
            if chain:
                stub_chains[i] = chain
        eligible -= {idx for chain in stub_chains.values() for idx in chain}

        succ = {s: [(d, e) for d, e in edges if d in eligible]
                for s, edges in full_succ.items() if s in eligible}
        pred = {d: [s for s in srcs if s in eligible]
                for d, srcs in full_pred.items() if d in eligible}

        order = [i for i in self.topological_order(len(nodes), succ, pred) if i in eligible]
        layer = self.assign_layers(order, pred)
        lane = self.assign_lanes(order, succ, pred)

        widths = {i: self.target_width(nodes[i]) for i in range(len(nodes))}
        layer_width: dict[int, int] = {}
        for node, lyr in layer.items():
            layer_width[lyr] = max(layer_width.get(lyr, 0), widths[node])

        centre_x: dict[int, int] = {}
        for lyr in sorted(layer_width):
            if lyr == 0:
                centre_x[lyr] = self.origin_x
            else:
                previous = centre_x[lyr - 1]
                centre_x[lyr] = (previous + layer_width[lyr - 1] // 2
                                 + self.edge_gap + layer_width[lyr] // 2)

        # Lanes are stacked from the tallest node on each, so a loop container
        # pushes the lane below it clear instead of being drawn through.
        lane_height: dict[int, int] = {}
        for node, index in lane.items():
            lane_height[index] = max(lane_height.get(index, 0), self.height_of(nodes[node]))

        # Rule 15 — splits with a stub chain, grouped by their own lane, so the
        # lane-depth pass below can reserve room for whatever hangs beneath them.
        stub_by_lane: dict[int, list[int]] = {}
        for s in stub_chains:
            stub_by_lane.setdefault(lane[s], []).append(s)

        # lane_bottom tracks each lane's true bottom edge — ordinarily that's
        # just lane_y + lane_height/2, but a lane holding a stub stack extends
        # further down than its own tallest node, and the NEXT lane has to
        # clear that, not just the lane's nominal height.
        lane_y: dict[int, int] = {}
        lane_bottom: dict[int, int] = {}
        for index in sorted(lane_height):
            if index == 0 or (index - 1) not in lane_y:
                lane_y[index] = self.origin_y
            else:
                lane_y[index] = (lane_bottom[index - 1]
                                 + self.lane_gap + lane_height[index] // 2)
            bottom = lane_y[index] + lane_height[index] // 2
            for s in stub_by_lane.get(index, []):
                positions = self._stub_positions(nodes, s, stub_chains[s],
                                                 centre_x[layer[s]], lane_y[index])
                last = stub_chains[s][-1]
                bottom = max(bottom, positions[last][1] + self.height_of(nodes[last]) // 2)
            lane_bottom[index] = bottom

        result = {
            node: {
                "x": centre_x[layer[node]],
                "y": lane_y[lane[node]],
                "width": widths[node],
                "layer": layer[node],
                "lane": lane[node],
            }
            for node in layer
        }

        # Rule 15 — now that lane_y is final, place the stub chains themselves.
        # Same helper, same inputs as the reservation pass above, so this
        # always agrees with the depth already reserved for it.
        for s, chain in stub_chains.items():
            positions = self._stub_positions(nodes, s, chain, result[s]["x"], result[s]["y"])
            for idx in chain:
                x, y = positions[idx]
                result[idx] = {
                    "x": x, "y": y, "width": widths[idx],
                    "layer": result[s]["layer"], "lane": result[s]["lane"],
                }

        return result

    def container_has_skip(self, layout: dict, flows: list[dict], container: str) -> bool:
        """Whether any connector inside `container` bows below its lane."""
        for flow in flows:
            src = self._index_in(flow["origin"], container)
            dst = self._index_in(flow["destination"], container)
            if src is None or dst is None or src not in layout or dst not in layout:
                continue
            if (layout[src]["lane"] == layout[dst]["lane"]
                    and layout[dst]["layer"] - layout[src]["layer"] > 1):
                return True
        return False

    def fit_children(self, children: list[dict], layout: dict,
                     extra_bottom: int = 0) -> tuple[dict, tuple[int, int]]:
        """Shift a loop's child layout to respect padding, and size the container.

        Child coordinates are relative to the container's TOP-LEFT corner, so the
        laid-out block is translated until its left/top extents equal the
        configured padding.

        `extra_bottom` reserves room for a skip connector's downward bow. Without
        it the container is sized to the boxes alone and the bowed arrow escapes
        through the bottom of the loop.
        """
        pad = self._loop
        if not layout:
            return layout, (pad["pad_left"] + pad["pad_right"],
                            pad["pad_top"] + pad["pad_bottom"] + extra_bottom)

        def half_h(i: int) -> int:
            return self.height_of(children[i]) // 2

        top = min(p["y"] - half_h(i) for i, p in layout.items())
        content_h = max(p["y"] + half_h(i) for i, p in layout.items()) - top

        # Height first, then centre the children inside it. If centring would
        # push them above pad_top — the room the loop header needs — grow the
        # container instead so it stays both padded and balanced.
        height = content_h + pad["pad_top"] + pad["pad_bottom"] + extra_bottom
        offset = (height - content_h) // 2
        if offset < pad["pad_top"]:
            offset = pad["pad_top"]
            height = content_h + 2 * pad["pad_top"]

        dx = pad["pad_left"] - min(p["x"] - p["width"] // 2 for p in layout.values())
        dy = offset - top
        shifted = {i: {**p, "x": p["x"] + dx, "y": p["y"] + dy} for i, p in layout.items()}

        width = max(p["x"] + p["width"] // 2 for p in shifted.values()) + pad["pad_right"]
        return shifted, (width, height)

    def compute_layout_tree(self, nodes: list[dict], flows: list[dict],
                            container: str = TOP_LEVEL) -> dict:
        """Layout for a container and, recursively, every loop inside it.

        Depth-first on purpose: a loop's container size depends on its children,
        and the PARENT's horizontal spacing depends on that size (Rule 1 works in
        edge gaps). So children are laid out and the container measured before
        the enclosing grid is computed.

        Returns {"layout": {...}, "loops": {index: {"size": (w, h), "tree": {...}}}}.
        """
        resolved = list(nodes)
        loops: dict[int, dict] = {}

        for index, node in enumerate(nodes):
            if node.get("$Type") != "Microflows$LoopedActivity":
                continue
            children = (node.get("objectCollection") or {}).get("objects") or []
            if not children:
                continue

            child_path = self.loop_container_path(index, container)
            inner = self.compute_layout_tree(children, flows, child_path)
            # A skip connector inside the loop bows below the boxes; the
            # container has to be tall enough to contain the arrow, not just the
            # activities.
            bow = (self.skip_bow
                   if self.container_has_skip(inner["layout"], flows, child_path) else 0)

            # Measure against the children as they will BE, not as they were. A
            # nested loop that just grew still carries its old height on the
            # original node, and measuring that leaves the parent short — the
            # layout then shifts again on the next run instead of converging.
            measured = list(children)
            for j, sub in inner["loops"].items():
                measured[j] = {**children[j],
                               "size": {"width": sub["size"][0], "height": sub["size"][1]}}

            placed, size = self.fit_children(measured, inner["layout"], extra_bottom=bow)
            inner["layout"] = placed

            loops[index] = {"size": size, "tree": inner}
            resolved[index] = {**node, "size": {"width": size[0], "height": size[1]}}

        return {"layout": self.compute_layout(resolved, flows, container), "loops": loops}

    # -- Rule 8 -------------------------------------------------------------
    def connection_indices(self, from_lane: int, to_lane: int,
                           layer_span: int = 1) -> tuple[int, int]:
        """Which edges of the two boxes a connector should attach to.

        `layer_span` is how many layers the edge crosses. A same-lane edge that
        spans more than one layer skips over intervening nodes, so it must route
        below them instead of straight through.

        Direction matters across lanes. Descending into a branch leaves the
        bottom and enters the top. Climbing back out — a branch rejoining its
        merge — must not do the reverse: the straight diagonal would cut across
        the branch's own activities, which sit on its lane between it and the
        merge. It routes underneath them and enters the merge from below.

        Rule 15: a stub chain shares its split's lane AND layer by construction
        (see compute_layout), so its edges arrive here as from_lane == to_lane
        with layer_span == 0 — a combination no ordinary graph edge can ever
        produce, since longest-path layering (Rule 5) strictly increases layer
        on every real edge. That makes span == 0 an unambiguous signal for "this
        is a straight-down connector", routed the same as a lane drop (leaves
        the bottom, enters the top) rather than same_lane's horizontal (1, 3).
        """
        if from_lane > to_lane:
            key = "rejoin_lane"
        elif from_lane < to_lane:
            key = "lower_lane"
        elif layer_span == 0:
            key = "stub_down"
        elif layer_span > 1:
            key = "skip_lane"
        else:
            key = "same_lane"
        conn = self._connections[key]
        return conn["origin"], conn["destination"]

    def lines_through_nodes(self, layout: dict, flows: list[dict], nodes: list[dict],
                            container: str = TOP_LEVEL) -> list[tuple[tuple, int]]:
        """Edges whose straight run passes through a node that is not an endpoint.

        This is the defect Rule 8's skip case exists to prevent — distinct from a
        crossing (Rule 12), where two connectors intersect each other.
        """
        hits = []
        for flow in flows:
            src = self._index_in(flow["origin"], container)
            dst = self._index_in(flow["destination"], container)
            if src is None or dst is None or src not in layout or dst not in layout:
                continue
            p = (layout[src]["x"], layout[src]["y"])
            q = (layout[dst]["x"], layout[dst]["y"])
            for i, place in layout.items():
                if i in (src, dst):
                    continue
                half_w = place["width"] // 2
                half_h = self.height_of(nodes[i]) // 2
                left, right = place["x"] - half_w, place["x"] + half_w
                top, bottom = place["y"] - half_h, place["y"] + half_h
                corners = [(left, top), (right, top), (right, bottom), (left, bottom)]
                if any(self._segments_cross(p, q, corners[k], corners[(k + 1) % 4])
                       for k in range(4)):
                    hits.append(((src, dst), i))
        return hits

    # -- Rule 9 -------------------------------------------------------------
    def loop_container_size(self, children: list[dict]) -> tuple[int, int]:
        """Size for a loop container that must enclose `children`.

        Children carry loop-relative centres, so extents are measured from the
        container's own top-left corner.
        """
        if not children:
            return (self._loop["pad_left"] + self._loop["pad_right"],
                    self._loop["pad_top"] + self._loop["pad_bottom"])

        right = max(c["x"] + self.width_of(c) // 2 for c in children)
        bottom = max(c["y"] + self.height_of(c) // 2 for c in children)
        return (right + self._loop["pad_right"], bottom + self._loop["pad_bottom"])

    # -- Rule 11 ------------------------------------------------------------
    def docstring_template(self, summary: str = "", parameters: list[str] | None = None,
                           returns: str = "") -> str:
        """A skeleton docstring in the configured shape.

        Deliberately leaves the prose empty — describing what a flow does is
        authorship, and generated filler is worse than a blank, because a wrong
        description is more damaging than a missing one.
        """
        body = {
            "Purpose": summary,
            "Parameters": ", ".join(parameters) if parameters else "",
            "Returns": returns,
        }
        return "\n".join(f"{s}: {body.get(s, '')}".rstrip() for s in self.docstring_sections)

    def docstring_missing_sections(self, text: str) -> list[str]:
        """Configured sections absent from an existing annotation."""
        lowered = (text or "").lower()
        return [s for s in self.docstring_sections if s.lower() not in lowered]

    # -- Rule 12 ------------------------------------------------------------
    @staticmethod
    def _orientation(a: tuple, b: tuple, c: tuple) -> float:
        return (b[1] - a[1]) * (c[0] - b[0]) - (b[0] - a[0]) * (c[1] - b[1])

    @classmethod
    def _segments_cross(cls, p1, q1, p2, q2) -> bool:
        """Strict crossing only — segments that merely touch do not count."""
        d1, d2 = cls._orientation(p1, q1, p2), cls._orientation(p1, q1, q2)
        d3, d4 = cls._orientation(p2, q2, p1), cls._orientation(p2, q2, q1)
        return (d1 > 0) != (d2 > 0) and (d3 > 0) != (d4 > 0)

    def find_crossings(self, layout: dict, flows: list[dict],
                       container: str = TOP_LEVEL) -> list[tuple[tuple, tuple]]:
        """Pairs of flows whose lines cross, as ((src,dst), (src,dst)).

        Flows sharing a node are skipped — they meet at a box, which is not a
        crossing. Lines are approximated as straight centre-to-centre segments;
        Studio Pro draws bezier curves, so this is indicative, not exact.
        """
        edges = []
        for flow in flows:
            src = self._index_in(flow["origin"], container)
            dst = self._index_in(flow["destination"], container)
            if src is None or dst is None or src not in layout or dst not in layout:
                continue
            edges.append((src, dst,
                          (layout[src]["x"], layout[src]["y"]),
                          (layout[dst]["x"], layout[dst]["y"])))

        crossings = []
        for i, (s1, d1, p1, q1) in enumerate(edges):
            for s2, d2, p2, q2 in edges[i + 1:]:
                if {s1, d1} & {s2, d2}:
                    continue
                if self._segments_cross(p1, q1, p2, q2):
                    crossings.append(((s1, d1), (s2, d2)))
        return crossings

    # -- Rule 13 ------------------------------------------------------------
    def is_integration_point(self, node: dict) -> bool:
        if node.get("$Type") in self.integration_node_types:
            return True
        action = node.get("action")
        return isinstance(action, dict) and action.get("$Type") in self.integration_actions

    def integration_points_missing_annotation(self, nodes: list[dict]) -> list[int]:
        """Indices of integration activities with no annotation nearby.

        Proximity, because annotations carry no structural link to activities —
        the microflow document has no annotation-connection array to consult.
        """
        notes = [n for n in nodes if n.get("$Type") == "Microflows$Annotation"
                 and isinstance(n.get("relativeMiddlePoint"), dict)]
        flagged = []
        for index, node in enumerate(nodes):
            if not self.is_integration_point(node):
                continue
            point = node.get("relativeMiddlePoint")
            if not isinstance(point, dict):
                continue
            near = any(
                abs(n["relativeMiddlePoint"]["x"] - point["x"]) <= self.integration_proximity
                and abs(n["relativeMiddlePoint"]["y"] - point["y"]) <= self.integration_proximity
                for n in notes
            )
            if not near:
                flagged.append(index)
        return flagged

    def lay_out_chain(self, nodes: list[dict], start_x: int) -> list[int]:
        """Centre x for each node in a straight left-to-right chain."""
        xs: list[int] = []
        for i, node in enumerate(nodes):
            xs.append(start_x if i == 0 else self.place_after(nodes[i - 1], xs[-1], node))
        return xs


def _selftest() -> int:
    """Check Rule 1 against the real geometry of Main.SUB_PDFGen.

    SUB_PDFGen is clean (not MPR008-flagged), so it is the reference for what
    'correct' looks like. Its observed edge gaps are 81/79/73/69, which the rule
    normalises to a uniform 70 — so positions shift by a few px. That is
    intended; the assertion is on the RULE, not on reproducing the file exactly.
    """
    rules = Rules.load()
    failures = 0

    activity = {"$Type": "Microflows$ActionActivity", "size": {"width": 120, "height": 60}}
    start = {"$Type": "Microflows$StartEvent", "size": {"width": 20, "height": 20}}
    end = {"$Type": "Microflows$EndEvent", "size": {"width": 20, "height": 20}}
    split = {"$Type": "Microflows$ExclusiveSplit", "size": {"width": 90, "height": 60}}

    def check(label: str, got, want) -> None:
        nonlocal failures
        ok = got == want
        failures += 0 if ok else 1
        print(f"  [{'ok' if ok else 'FAIL'}] {label}: got {got}, want {want}")

    print("Rule 1 — horizontal spacing")
    check("activity -> activity is the stated 190", rules.centre_pitch(activity, activity), 190)
    check("start event -> activity", rules.centre_pitch(start, activity), 140)
    check("activity -> end event", rules.centre_pitch(activity, end), 140)
    check("activity -> split", rules.centre_pitch(activity, split), 175)

    print("\nChain layout (SUB_PDFGen main lane: start, 3 activities, end)")
    chain = [start, activity, activity, activity, end]
    xs = rules.lay_out_chain(chain, start_x=-438)
    print(f"  computed: {xs}")
    print("  observed: [-438, -287, -88, 105, 244]  (edge gaps 81/79/73/69)")
    deltas = [b - a for a, b in zip(xs, xs[1:])]
    check("chain deltas normalise to the rule", deltas, [140, 190, 190, 140])

    print("\nRule 2 — caption-driven width")

    def act(action: dict, **kw) -> dict:
        node = {
            "$Type": "Microflows$ActionActivity",
            "size": {"width": 120, "height": 60},
            "caption": "",
            "autoGenerateCaption": True,
            "action": action,
        }
        node.update(kw)
        return node

    # Shapes below are copied from real reads, not invented.
    call = act({"$Type": "Microflows$MicroflowCallAction",
                "microflowCall": {"$Type": "Microflows$MicroflowCall",
                                  "microflow": "Core.SUB_AutogenPassword"}})
    java = act({"$Type": "Microflows$JavaActionCallAction",
                "javaAction": "DocumentGeneration.JA_GenerateDocument"})
    retrieve = act({"$Type": "Microflows$RetrieveAction",
                    "retrieveSource": {"$Type": "Microflows$DatabaseRetrieveSource",
                                       "entity": "Email_Connector.EmailTemplate"}})
    commit = act({"$Type": "Microflows$CommitAction", "commitVariableName": "Template"})
    unknown = act({"$Type": "Microflows$SomeActionWeHaveNotMapped"})
    stale = act({"$Type": "Microflows$CommitAction", "commitVariableName": "Template"},
                caption="Activity")
    explicit = act({"$Type": "Microflows$SomeActionWeHaveNotMapped"},
                   caption="Send the approval email", autoGenerateCaption=False)
    verbose = act({"$Type": "Microflows$MicroflowCallAction",
                   "microflowCall": {"$Type": "Microflows$MicroflowCall",
                                     "microflow": "Main.SUB_" + "X" * 45}})

    check("qualified name strips module", rules.caption_of(call), "SUB_AutogenPassword")
    check("java action name", rules.caption_of(java), "JA_GenerateDocument")
    check("nested retrieve entity", rules.caption_of(retrieve), "EmailTemplate")
    check("literal variable name", rules.caption_of(commit), "Template")
    check("unmapped action -> None", rules.caption_of(unknown), None)
    check("stale caption ignored when autogen", rules.caption_of(stale), "Template")
    check("explicit caption wins when not autogen", rules.caption_of(explicit),
          "Send the approval email")

    check("SUB_AutogenPassword widens", rules.target_width(call), 180)
    check("short caption stays at default", rules.target_width(commit), 120)
    check("unmapped action stays at default", rules.target_width(unknown), 120)
    check("long caption capped at 2.5x", rules.target_width(verbose), 300)
    check("long caption reports wrapping", rules.wraps(verbose), True)
    check("normal caption does not wrap", rules.wraps(call), False)

    print("\n  Rule 1 + Rule 2 together (variable widths):")
    xs = rules.lay_out_chain([call, java, commit], start_x=0)
    print(f"    widths  : {[rules.target_width(n) for n in (call, java, commit)]}")
    print(f"    centres : {xs}")

    print("\nRule 3 — parameter placement")
    param = {"$Type": "Microflows$MicroflowParameterObject", "size": {"width": 30, "height": 30}}
    origin = {"$Type": "Microflows$StartEvent", "size": {"width": 20, "height": 20}}

    # Expected geometry is derived from the config, not restated as literals —
    # retuning mflayout.toml must not mean hand-editing these numbers too.
    bottom = -10 - rules.param_clearance - 15          # start top, gap, half a param
    pitch = 30 + rules.param_stack_gap                 # centre-to-centre in a column
    column = 30 + rules.param_column_gap               # centre-to-centre across columns

    one = rules.place_parameters([param], origin, 0, 0)
    check("single parameter sits above the start event", one, [(0, bottom)])
    check("it clears the start event by the configured gap",
          (0 - 10) - (one[0][1] + 15), rules.param_clearance)

    five = rules.place_parameters([param] * 5, origin, 0, 0)
    check("5 params -> 3 up, then a column to the left", five,
          [(0, bottom), (0, bottom - pitch), (0, bottom - 2 * pitch),
           (-column, bottom), (-column, bottom - pitch)])
    check("column 0 shares the start event's x", {x for x, _ in five[:3]}, {0})
    check("column 1 is one pitch to the left", {x for x, _ in five[3:]}, {-column})
    check("columns are y-aligned row for row",
          [y for _, y in five[:2]], [y for _, y in five[3:5]])

    three = rules.place_parameters([param] * 3, origin, 0, 0)
    check("exactly 3 stays in one column", {x for x, _ in three}, {0})
    four = rules.place_parameters([param] * 4, origin, 0, 0)
    check("4th starts the next column at the bottom", four[3], (-column, bottom))
    check("no parameters -> nothing placed", rules.place_parameters([], origin, 0, 0), [])

    seven = rules.place_parameters([param] * 7, origin, 0, 0)
    check("7 params spill to a third column", seven[6], (-2 * column, bottom))

    print("\nRule 4 — docstring annotation")
    short = "Send Approval Email"
    real = "Generates a PDF for the given PDF month helper"
    long = ("Builds one PDF per consultant per project for the selected month, "
            "zips them together and emails the archive to the requesting HR user.")

    w1, h1 = rules.annotation_box(short)
    check("short text sits under the cap", w1 < rules.note_max_width, True)
    check("short text uses the minimum height", h1, rules.note_min_height)

    w2, h2 = rules.annotation_box(real)
    check("45-char text hits the width cap", w2, 300)
    # Real data point: this exact text lives in Main.SUB_PDFGen at 230x50, i.e.
    # Studio Pro fits its 2 wrapped lines inside the 50px minimum.
    check("...wraps to 2 lines and still fits 50px", h2, 50)

    w3, h3 = rules.annotation_box(long)
    check("long text does not exceed max width", w3, rules.note_max_width)
    check("long text grows in height instead", h3 > rules.note_min_height, True)

    # The defining property: past the cap, only height changes.
    w4, h4 = rules.annotation_box(long + " " + long)
    check("doubling the text keeps the width", w4, w3)
    check("doubling the text increases the height", h4 > h3, True)

    x_s, y_s, _, hs = rules.place_annotation(short, origin, 0, 0, param)
    x_l, y_l, _, hl = rules.place_annotation(long, origin, 0, 0, param)
    check("annotation sits right of the parameter column", x_s > 0, True)
    check("left edge clears the parameter by the cushion",
          (x_s - w1 // 2) - 15, rules.note_cushion)
    check("bottom edge is pinned as it grows",
          y_s + hs // 2, y_l + hl // 2)
    check("taller annotation grows upward", y_l < y_s, True)

    lone = {"$Type": "Microflows$Annotation", "relativeMiddlePoint": {"x": 500, "y": 500}}
    check("a lone annotation is the docstring",
          rules.annotation_role(lone, [origin, lone]), "docstring")

    header = {"$Type": "Microflows$Annotation", "relativeMiddlePoint": {"x": 60, "y": -150}}
    inline = {"$Type": "Microflows$Annotation", "relativeMiddlePoint": {"x": 900, "y": 40}}
    start_at_origin = dict(origin, relativeMiddlePoint={"x": 0, "y": 0})
    scene = [start_at_origin, header, inline]
    check("header annotation is the docstring",
          rules.annotation_role(header, scene), "docstring")
    check("inline annotation is left alone",
          rules.annotation_role(inline, scene), "inline")

    print("\nRules 5-7 — origin, lanes, merges")
    # start -> A -> split -{normal}-> B -> end
    #                     \{error} -> C ------^
    graph_nodes = [
        {"$Type": "Microflows$StartEvent", "size": {"width": 20, "height": 20}},
        act({"$Type": "Microflows$CommitAction", "commitVariableName": "Obj"}),
        {"$Type": "Microflows$ExclusiveSplit", "size": {"width": 90, "height": 60}},
        act({"$Type": "Microflows$CommitAction", "commitVariableName": "Main"}),
        act({"$Type": "Microflows$CommitAction", "commitVariableName": "Err"}),
        {"$Type": "Microflows$EndEvent", "size": {"width": 20, "height": 20}},
    ]

    def flow(src: int, dst: int, error: bool = False) -> dict:
        return {"origin": f"$id(/objectCollection/objects/{src})",
                "destination": f"$id(/objectCollection/objects/{dst})",
                "isErrorHandler": error}

    graph_flows = [flow(0, 1), flow(1, 2), flow(2, 3), flow(2, 4, error=True),
                   flow(3, 5), flow(4, 5)]
    layout = rules.compute_layout(graph_nodes, graph_flows)

    check("start event pinned to the configured origin",
          (layout[0]["x"], layout[0]["y"]), (rules.origin_x, rules.origin_y))
    check("longest-path layering puts the merge last", layout[5]["layer"], 4)
    check("main lane continues through the normal branch", layout[3]["lane"], 0)
    check("error branch is pushed below", layout[4]["lane"], 1)
    check("error branch drops by the lane offset",
          layout[4]["y"] - layout[3]["y"], rules.lane_gap + 60)
    check("merge returns to the highest lane", layout[5]["lane"], 0)
    check("merge is back on the main lane's y", layout[5]["y"], rules.origin_y)
    check("branch siblings share a column", layout[3]["x"], layout[4]["x"])
    check("x increases with layer", [layout[i]["x"] for i in (0, 1, 2, 3, 5)],
          sorted(layout[i]["x"] for i in (0, 1, 2, 3, 5)))

    # Rule 5's real payoff: running the engine twice must not move anything.
    again = rules.compute_layout(graph_nodes, graph_flows)
    check("layout is idempotent", layout, again)

    print("\nContainer scoping (regression: loop children share the top-level flows array)")
    # Paths copied verbatim from Main.SUB_SendEmail_Template.
    mixed = [
        flow(0, 8),
        {"origin": "$id(/objectCollection/objects/6/objectCollection/objects/0)",
         "destination": "$id(/objectCollection/objects/6/objectCollection/objects/1)",
         "isErrorHandler": False},
        {"origin": "$id(/objectCollection/objects/6/objectCollection/objects/1)",
         "destination": "$id(/objectCollection/objects/6/objectCollection/objects/2)",
         "isErrorHandler": False},
    ]
    top_succ, _ = rules.build_graph(mixed)
    check("loop-child edges excluded from the top-level graph", top_succ, {0: [(8, False)]})

    loop_path = rules.loop_container_path(6)
    check("loop container path", loop_path, "/objectCollection/objects/6/objectCollection")
    loop_succ, _ = rules.build_graph(mixed, loop_path)
    check("the same array yields the loop's own subgraph",
          loop_succ, {0: [(1, False)], 1: [(2, False)]})
    check("a loop child is not mistaken for a top-level node",
          rules._index_in("$id(/objectCollection/objects/6/objectCollection/objects/0)",
                          rules.TOP_LEVEL), None)

    print("\nRule 8 — connection points")
    check("same lane connects right -> left", rules.connection_indices(0, 0), (1, 3))
    check("dropping a lane connects bottom -> top", rules.connection_indices(0, 1), (2, 0))
    # A split branching straight to the merge skips the activities between them;
    # drawn right->left it cuts through every one of them.
    check("skipping layers on one lane routes below",
          rules.connection_indices(0, 0, layer_span=3), (2, 2))
    check("adjacent layers are not a skip", rules.connection_indices(0, 0, layer_span=1), (1, 3))
    check("a lane change wins over the skip case",
          rules.connection_indices(0, 1, layer_span=4), (2, 0))
    # Climbing back to a higher lane is NOT the mirror of dropping into one. A
    # branch rejoining its merge has its own activities on its lane to the right,
    # so it sweeps underneath them and enters the merge from below.
    check("rejoining a higher lane sweeps under and enters the bottom",
          rules.connection_indices(2, 0), (2, 2))
    check("a one-lane rejoin routes the same way", rules.connection_indices(1, 0), (2, 2))
    check("descent and rejoin are not mirror images",
          rules.connection_indices(0, 2) != rules.connection_indices(2, 0), True)

    straight = {0: {"x": 0, "y": 200, "width": 90, "layer": 0, "lane": 0},
                1: {"x": 300, "y": 200, "width": 120, "layer": 1, "lane": 0},
                2: {"x": 600, "y": 200, "width": 40, "layer": 2, "lane": 0}}
    blocked = rules.lines_through_nodes(
        straight, [flow(0, 2)],
        [{"$Type": "Microflows$ExclusiveSplit", "size": {"width": 90, "height": 60}},
         {"$Type": "Microflows$ActionActivity", "size": {"width": 120, "height": 60}},
         {"$Type": "Microflows$ExclusiveMerge", "size": {"width": 40, "height": 40}}])
    check("a skip edge is detected passing through the node it jumps",
          blocked, [((0, 2), 1)])
    check("an adjacent edge passes through nothing",
          rules.lines_through_nodes(straight, [flow(0, 1)],
                                    [{"$Type": "Microflows$ExclusiveSplit",
                                      "size": {"width": 90, "height": 60}},
                                     {"$Type": "Microflows$ActionActivity",
                                      "size": {"width": 120, "height": 60}},
                                     {"$Type": "Microflows$ExclusiveMerge",
                                      "size": {"width": 40, "height": 40}}]), [])

    print("\nRule 9 — loop container sizing")
    kids = [{"$Type": "Microflows$ActionActivity", "size": {"width": 120, "height": 60},
             "x": 75, "y": 165},
            {"$Type": "Microflows$ActionActivity", "size": {"width": 120, "height": 60},
             "x": 500, "y": 165}]
    pad = rules._loop
    lw, lh = rules.loop_container_size(kids)
    check("container extends past its rightmost child", lw, 500 + 60 + pad["pad_right"])
    check("container extends past its lowest child", lh, 165 + 30 + pad["pad_bottom"])
    check("empty loop still gets padding", rules.loop_container_size([]),
          (pad["pad_left"] + pad["pad_right"], pad["pad_top"] + pad["pad_bottom"]))

    # Recursion: a loop's children are laid out and the container measured before
    # the parent grid, because the container's width feeds Rule 1's edge gaps.
    loop_kids = [
        {"$Type": "Microflows$StartEvent", "size": {"width": 20, "height": 20}},
        act({"$Type": "Microflows$CommitAction", "commitVariableName": "A"}),
    ]
    parent = [
        {"$Type": "Microflows$StartEvent", "size": {"width": 20, "height": 20}},
        {"$Type": "Microflows$LoopedActivity", "size": {"width": 9999, "height": 9999},
         "objectCollection": {"objects": loop_kids}},
    ]
    parent_flows = [
        flow(0, 1),
        {"origin": "$id(/objectCollection/objects/1/objectCollection/objects/0)",
         "destination": "$id(/objectCollection/objects/1/objectCollection/objects/1)",
         "isErrorHandler": False},
    ]
    tree = rules.compute_layout_tree(parent, parent_flows)
    check("loop children are laid out", sorted(tree["loops"][1]["tree"]["layout"]), [0, 1])
    check("stale container size is replaced by a measured one",
          tree["layout"][1]["width"], tree["loops"][1]["size"][0])
    check("container size is not the stale 9999", tree["layout"][1]["width"] < 9999, True)
    child_layout = tree["loops"][1]["tree"]["layout"]
    check("children respect left padding",
          min(p["x"] - p["width"] // 2 for p in child_layout.values()), pad["pad_left"])

    # A loop whose interior contains a skip connector must be tall enough for the
    # arrow's bow, or it escapes through the bottom of the container.
    bow_kids = [
        {"$Type": "Microflows$ExclusiveSplit", "size": {"width": 90, "height": 60}},
        act({"$Type": "Microflows$CommitAction", "commitVariableName": "A"}),
        {"$Type": "Microflows$ExclusiveMerge", "size": {"width": 40, "height": 40}},
    ]
    bow_parent = [
        {"$Type": "Microflows$StartEvent", "size": {"width": 20, "height": 20}},
        {"$Type": "Microflows$LoopedActivity", "size": {"width": 1, "height": 1},
         "objectCollection": {"objects": bow_kids}},
    ]
    def inner_flow(a: int, b: int) -> dict:
        return {"origin": f"$id(/objectCollection/objects/1/objectCollection/objects/{a})",
                "destination": f"$id(/objectCollection/objects/1/objectCollection/objects/{b})",
                "isErrorHandler": False}
    no_skip = rules.compute_layout_tree(
        bow_parent, [flow(0, 1), inner_flow(0, 1), inner_flow(1, 2)])
    with_skip = rules.compute_layout_tree(
        bow_parent, [flow(0, 1), inner_flow(0, 1), inner_flow(1, 2), inner_flow(0, 2)])
    # Asserting the DIFFERENCE in heights is wrong: the no-bow container is
    # itself grown a little so centring can respect pad_top. What has to hold is
    # that a bowed connector has room to dip without leaving the container.
    def clearance_below(tree_: dict) -> int:
        inner_ = tree_["loops"][1]
        rows = inner_["tree"]["layout"]
        bottom_ = max(p["y"] + rules.height_of(bow_kids[i]) // 2 for i, p in rows.items())
        return inner_["size"][1] - bottom_

    check("a bowed connector has room to dip inside the container",
          clearance_below(with_skip) >= rules.skip_bow, True)
    check("a loop with no skip connector is not padded for a bow",
          clearance_below(no_skip) < rules.skip_bow, True)

    def centred(tree_: dict) -> bool:
        inner_ = tree_["loops"][1]
        rows = inner_["tree"]["layout"]
        heights = {i: rules.height_of(bow_kids[i]) for i in rows}
        top_ = min(p["y"] - heights[i] // 2 for i, p in rows.items())
        bottom_ = max(p["y"] + heights[i] // 2 for i, p in rows.items())
        return abs(top_ - (inner_["size"][1] - bottom_)) <= 1

    check("children are centred vertically without a bow", centred(no_skip), True)
    check("children stay centred once a bow is reserved", centred(with_skip), True)
    check("the loop header's minimum top padding is still respected",
          min(p["y"] - rules.height_of(bow_kids[i]) // 2
              for i, p in no_skip["loops"][1]["tree"]["layout"].items()) >= pad["pad_top"],
          True)
    check("children clear the iterator on the left",
          min(p["x"] - p["width"] // 2
              for p in no_skip["loops"][1]["tree"]["layout"].values()), pad["pad_left"])

    # Nested loops: the outer container must measure the inner one at its NEW
    # height. Measuring the stale height leaves the parent short, and the layout
    # shifts again on the next run instead of converging.
    deep_inner = [act({"$Type": "Microflows$CommitAction", "commitVariableName": "Deep"})]
    deep_mid = [{"$Type": "Microflows$LoopedActivity", "size": {"width": 1, "height": 1},
                 "objectCollection": {"objects": deep_inner}}]
    deep_outer = [{"$Type": "Microflows$StartEvent", "size": {"width": 20, "height": 20}},
                  {"$Type": "Microflows$LoopedActivity", "size": {"width": 1, "height": 1},
                   "objectCollection": {"objects": deep_mid}}]
    deep = rules.compute_layout_tree(deep_outer, [flow(0, 1)])
    outer_loop = deep["loops"][1]
    inner_loop = outer_loop["tree"]["loops"][0]
    inner_h = inner_loop["size"][1]
    placed_y = outer_loop["tree"]["layout"][0]["y"]
    check("a nested loop is laid out", inner_h > 1, True)
    check("the outer container measures the inner loop's NEW height",
          outer_loop["size"][1] >= placed_y + inner_h // 2 + pad["pad_bottom"], True)
    check("the inner loop sits inside its parent",
          placed_y - inner_h // 2 >= pad["pad_top"], True)

    print("\nRule 10 — deterministic branch ordering")

    def cased(src: int, dst: int, value: str | None = None, error: bool = False) -> dict:
        f = flow(src, dst, error)
        f["caseValues"] = ([{"$Type": "Microflows$EnumerationCase", "value": value}]
                           if value else [])
        return f

    # "false" listed first in the array, but "true" must still take the main lane.
    reversed_flows = [flow(0, 1), flow(1, 2), cased(2, 4, "false"), cased(2, 3, "true"),
                      flow(3, 5), flow(4, 5)]
    reordered = rules.compute_layout(graph_nodes, reversed_flows)
    check("true branch takes the main lane regardless of array order",
          reordered[3]["lane"], 0)
    check("false branch is pushed below", reordered[4]["lane"], 1)
    check("ordering matches the array-order layout",
          {i: reordered[i]["lane"] for i in range(6)},
          {i: layout[i]["lane"] for i in range(6)})
    check("unlisted cases fall back to array order",
          rules.case_rank(cased(2, 3, "SomeEnumValue")), len(rules.case_order))
    check("errors still outrank case values",
          rules.compute_layout(graph_nodes,
                               [flow(0, 1), flow(1, 2), cased(2, 4, "true", error=True),
                                cased(2, 3, "false"), flow(3, 5), flow(4, 5)])[4]["lane"], 1)

    print("\nRule 6 — nested branches get contiguous lane bands")

    # The shape that made Main.ACT_Page_Approve cross its own connectors: the
    # outer split's FIRST branch contains a split of its own, so the outer
    # SECOND branch has to start below everything the inner one occupies.
    #
    #   0 -> 1 =true=> 2 -> 3 =true=> 4 --+
    #          |            =false=> 5 --+--> 7 -> 8
    #          =false=> 6 ---------------+
    nested = [flow(0, 1),
              cased(1, 2, "true"), cased(1, 6, "false"),
              flow(2, 3),
              cased(3, 4, "true"), cased(3, 5, "false"),
              flow(4, 7), flow(5, 7), flow(6, 7), flow(7, 8)]
    nsucc, npred = rules.build_graph(nested)
    norder = rules.topological_order(9, nsucc, npred)
    nlane = rules.assign_lanes(norder, nsucc, npred)

    check("inner split keeps the main lane", [nlane[2], nlane[3], nlane[4]], [0, 0, 0])
    check("inner false branch sits one lane down", nlane[5], 1)
    check("outer false branch clears the whole inner band", nlane[6], 2)
    check("the merge returns to the main lane", nlane[7], 0)
    inner_band = {nlane[i] for i in (2, 3, 4, 5)}
    outer_band = {nlane[6]}
    check("sibling subtrees never interleave", inner_band & outer_band, set())
    check("a region containing a split needs a lane per branch",
          rules.region_height(2, 7, nsucc, {n: i for i, n in enumerate(norder)}, {}), 2)
    check("a region with no split needs one lane",
          rules.region_height(6, 7, nsucc, {n: i for i, n in enumerate(norder)}, {}), 1)
    check("branches reconverge at the merge",
          rules.reconvergence(3, nsucc, {n: i for i, n in enumerate(norder)}), 7)

    print("\nRule 11 — docstring shape")
    template = rules.docstring_template()
    check("template carries every section",
          rules.docstring_missing_sections(template), [])
    check("template leaves the prose empty",
          template, "Purpose:\nParameters:\nReturns:")
    filled = rules.docstring_template("Sends the approval email.", ["EmailHelper"], "nothing")
    check("filled template mentions the parameter", "EmailHelper" in filled, True)
    check("a bare sentence is incomplete",
          rules.docstring_missing_sections("Sends an email using the given helper."),
          ["Purpose", "Parameters", "Returns"])
    check("matching is case-insensitive",
          rules.docstring_missing_sections("purpose: x  parameters: y  returns: z"), [])

    print("\nRule 12 — line crossings")
    check("a clean layout has no crossings",
          rules.find_crossings(layout, graph_flows), [])
    # A genuine X: 0->3 runs horizontally, 1->4 passes vertically through it.
    # NB an edge that merely *touches* another (a node sitting on someone else's
    # line) is not a crossing — that is a line-through-box problem, a different
    # check we do not yet make.
    tangle_layout = {0: {"x": 0, "y": 200}, 3: {"x": 200, "y": 200},
                     1: {"x": 100, "y": 100}, 4: {"x": 100, "y": 300}}
    tangle = [flow(0, 3), flow(1, 4)]
    check("crossing edges are detected", len(rules.find_crossings(tangle_layout, tangle)), 1)
    check("edges meeting at a node are not crossings",
          rules.find_crossings(tangle_layout, [flow(0, 3), flow(3, 4)]), [])

    print("\nRule 13 — annotations on integration points")
    java_node = act({"$Type": "Microflows$JavaActionCallAction",
                     "javaAction": "DocumentGeneration.JA_GenerateDocument"})
    java_node["relativeMiddlePoint"] = {"x": 1000, "y": 200}
    plain = act({"$Type": "Microflows$CommitAction", "commitVariableName": "X"})
    plain["relativeMiddlePoint"] = {"x": 1200, "y": 200}
    far_note = {"$Type": "Microflows$Annotation", "relativeMiddlePoint": {"x": 5000, "y": 5000}}
    near_note = {"$Type": "Microflows$Annotation", "relativeMiddlePoint": {"x": 1000, "y": 90}}

    check("java call is an integration point", rules.is_integration_point(java_node), True)
    check("a loop counts as a custom loop",
          rules.is_integration_point({"$Type": "Microflows$LoopedActivity"}), True)
    check("a commit is not", rules.is_integration_point(plain), False)
    check("unannotated java call is flagged",
          rules.integration_points_missing_annotation([java_node, plain, far_note]), [0])
    check("a nearby annotation clears it",
          rules.integration_points_missing_annotation([java_node, plain, near_note]), [])

    print("\nRule 15 — short false branches go straight down")

    continue_event = {"$Type": "Microflows$ContinueEvent", "size": {"width": 20, "height": 20}}
    break_event = {"$Type": "Microflows$BreakEvent", "size": {"width": 20, "height": 20}}
    merge_node = {"$Type": "Microflows$ExclusiveMerge", "size": {"width": 40, "height": 40}}

    def expect_stub_y(rules_: Rules, split_node: dict, chain_nodes: list[dict]) -> list[int]:
        """Independently recompute the vertical stack, for the test to check against."""
        ys = []
        y = 0
        prev_h = rules_.height_of(split_node)
        for n in chain_nodes:
            h = rules_.height_of(n)
            y = y + prev_h // 2 + rules_.edge_gap + h // 2
            ys.append(y)
            prev_h = h
        return ys

    def stub_scenario(terminal: dict, n_activities: int):
        """start -> split =true=> true_act -> true_end
                          =false=> [n_activities activities] -> terminal
        Returns (nodes, flows, split_index, chain_indices)."""
        nodes_ = [
            {"$Type": "Microflows$StartEvent", "size": {"width": 20, "height": 20}},  # 0
            dict(split),                                                              # 1
            act({"$Type": "Microflows$CommitAction", "commitVariableName": "T"}),      # 2
            {"$Type": "Microflows$EndEvent", "size": {"width": 20, "height": 20}},     # 3
        ]
        flows_ = [flow(0, 1), cased(1, 2, "true"), flow(2, 3)]
        prev = 1
        chain_ = []
        for k in range(n_activities):
            idx = len(nodes_)
            nodes_.append(act({"$Type": "Microflows$CommitAction", "commitVariableName": f"F{k}"}))
            flows_.append(cased(prev, idx, "false") if prev == 1 else flow(prev, idx))
            chain_.append(idx)
            prev = idx
        term_idx = len(nodes_)
        nodes_.append(dict(terminal))
        flows_.append(cased(prev, term_idx, "false") if prev == 1 else flow(prev, term_idx))
        chain_.append(term_idx)
        return nodes_, flows_, 1, chain_

    for label, terminal in (("EndEvent", end), ("ContinueEvent", continue_event),
                            ("BreakEvent", break_event)):
        s_nodes, s_flows, s_split, s_chain = stub_scenario(terminal, 2)
        s_layout = rules.compute_layout(s_nodes, s_flows)
        split_x, split_y = s_layout[s_split]["x"], s_layout[s_split]["y"]
        want_ys = expect_stub_y(rules, s_nodes[s_split], [s_nodes[i] for i in s_chain])
        check(f"2-activity chain ending in {label}: every node shares the split's x",
              [s_layout[i]["x"] for i in s_chain], [split_x] * len(s_chain))
        check(f"2-activity chain ending in {label}: y stacks by the vertical spacing formula",
              [s_layout[i]["y"] - split_y for i in s_chain], want_ys)

    s_nodes, s_flows, s_split, s_chain = stub_scenario(end, 3)
    s_layout = rules.compute_layout(s_nodes, s_flows)
    check("exactly 3 activities still qualifies",
          [s_layout[i]["x"] for i in s_chain], [s_layout[s_split]["x"]] * len(s_chain))

    f_nodes, f_flows, f_split, f_chain = stub_scenario(end, 4)
    f_layout = rules.compute_layout(f_nodes, f_flows)
    check("4 activities does not qualify: falls back to its own lane",
          f_layout[f_chain[0]]["lane"] != f_layout[f_split]["lane"], True)
    check("4 activities does not qualify: falls back to increasing layer, not the split's x",
          f_layout[f_chain[0]]["x"] != f_layout[f_split]["x"], True)

    reconverge_nodes = [
        {"$Type": "Microflows$StartEvent", "size": {"width": 20, "height": 20}},   # 0
        dict(split),                                                               # 1
        act({"$Type": "Microflows$CommitAction", "commitVariableName": "T"}),       # 2
        act({"$Type": "Microflows$CommitAction", "commitVariableName": "F"}),       # 3
        dict(merge_node),                                                          # 4
        {"$Type": "Microflows$EndEvent", "size": {"width": 20, "height": 20}},     # 5
    ]
    reconverge_flows = [flow(0, 1), cased(1, 2, "true"), cased(1, 3, "false"),
                        flow(2, 4), flow(3, 4), flow(4, 5)]
    r_succ, r_pred = rules.build_graph(reconverge_flows)
    r_false = rules.false_targets(reconverge_flows)
    check("a branch that reconverges to a merge does not qualify, even at 1 activity",
          rules.qualifies_as_stub(1, r_succ, r_pred, r_false, reconverge_nodes), None)

    nested_split_nodes = [
        {"$Type": "Microflows$StartEvent", "size": {"width": 20, "height": 20}},   # 0
        dict(split),                                                               # 1
        act({"$Type": "Microflows$CommitAction", "commitVariableName": "T"}),       # 2
        {"$Type": "Microflows$EndEvent", "size": {"width": 20, "height": 20}},     # 3
        act({"$Type": "Microflows$CommitAction", "commitVariableName": "F"}),       # 4
        dict(split),                                                               # 5 (nested split)
        {"$Type": "Microflows$EndEvent", "size": {"width": 20, "height": 20}},     # 6
        {"$Type": "Microflows$EndEvent", "size": {"width": 20, "height": 20}},     # 7
    ]
    nested_split_flows = [flow(0, 1), cased(1, 2, "true"), flow(2, 3),
                          cased(1, 4, "false"), flow(4, 5),
                          cased(5, 6, "true"), cased(5, 7, "false")]
    n_succ, n_pred = rules.build_graph(nested_split_flows)
    n_false = rules.false_targets(nested_split_flows)
    check("a branch containing a nested split does not qualify, even if short",
          rules.qualifies_as_stub(1, n_succ, n_pred, n_false, nested_split_nodes), None)

    idem_nodes, idem_flows, _, _ = stub_scenario(end, 2)
    first = rules.compute_layout(idem_nodes, idem_flows)
    second = rules.compute_layout(idem_nodes, idem_flows)
    check("a qualifying stub layout is idempotent", first, second)

    print("\nUnknown-size guard")
    try:
        rules.width_of({"$Type": "Microflows$LoopedActivity"})
        check("loop without size raises", "no error", "ValueError")
    except ValueError:
        check("loop without size raises", "ValueError", "ValueError")

    print(f"\n{'PASS' if failures == 0 else f'{failures} FAILURE(S)'}")
    return 1 if failures else 0


def _overlaps(nodes: list[dict], positions: dict, rules: Rules) -> list[tuple[int, int]]:
    """Pairs of graph nodes whose boxes intersect — what MPR008 reports."""
    hits = []
    items = sorted(positions)
    for i, a in enumerate(items):
        for b in items[i + 1:]:
            pa, pb = positions[a], positions[b]
            wa, wb = pa.get("width", 0), pb.get("width", 0)
            ha = rules.height_of(nodes[a]) if "height" not in pa else pa["height"]
            hb = rules.height_of(nodes[b]) if "height" not in pb else pb["height"]
            if (abs(pa["x"] - pb["x"]) * 2 < wa + wb
                    and abs(pa["y"] - pb["y"]) * 2 < ha + hb):
                hits.append((a, b))
    return hits


def _dry_run(path: Path) -> int:
    """Compute a layout for a real microflow and print a diff. Writes nothing."""
    rules = Rules.load()
    doc = json.loads(Path(path).read_text(encoding="utf-8"))
    nodes, flows = doc["nodes"], doc["flows"]

    print(f"DRY RUN — {doc['name']}  ({len(nodes)} nodes, {len(flows)} flows)")
    print("No model writes. Computed layout only.\n")

    tree = rules.compute_layout_tree(nodes, flows)
    layout = tree["layout"]

    def label(i: int) -> str:
        node = nodes[i]
        kind = node["$Type"].split("$", 1)[1]
        if kind == "ActionActivity":
            return rules.caption_of(node) or f"<{node['action']['$Type'].split('$')[1]}>"
        return node.get("name") or kind

    print(f"{'#':>3}  {'element':32} {'before':>13}  {'after':>13}  {'w':>9}  moved")
    print("-" * 92)
    moved = 0
    for i in sorted(layout):
        before = nodes[i]["relativeMiddlePoint"]
        after = layout[i]
        old_w = nodes[i]["size"]["width"]
        new_w = after["width"]
        shifted = (before["x"], before["y"]) != (after["x"], after["y"])
        moved += shifted
        width = f"{old_w}->{new_w}" if old_w != new_w else str(old_w)
        print(f"{i:>3}  {label(i)[:32]:32} "
              f"{f'({before['x']},{before['y']})':>13}  {f'({after['x']},{after['y']})':>13}  "
              f"{width:>9}  {'yes' if shifted else '.'}")

    unplaced = [i for i in range(len(nodes)) if i not in layout]
    print(f"\n{moved}/{len(layout)} graph nodes move. "
          f"{len(unplaced)} node(s) outside the flow graph: "
          f"{', '.join(label(i) for i in unplaced) or 'none'}")

    print("\nOVERLAPS (what MPR008 counts)")
    before_pos = {i: {"x": nodes[i]["relativeMiddlePoint"]["x"],
                      "y": nodes[i]["relativeMiddlePoint"]["y"],
                      "width": nodes[i]["size"]["width"],
                      "height": nodes[i]["size"]["height"]} for i in layout}
    print(f"  before: {len(_overlaps(nodes, before_pos, rules))}")
    print(f"  after : {len(_overlaps(nodes, layout, rules))}")

    print("\nCHECKS")
    crossings = rules.find_crossings(layout, flows)
    print(f"  line crossings (Rule 12): {len(crossings)}"
          + (f" -> {crossings}" if crossings else ""))
    through = rules.lines_through_nodes(layout, flows, nodes)
    print(f"  connectors passing through a node: {len(through)}"
          + (f" -> {through}" if through else "")
          + ("  [routed below by Rule 8's skip case]" if through else ""))
    missing = rules.integration_points_missing_annotation(nodes)
    print(f"  integration points without an annotation (Rule 13): "
          f"{[label(i) for i in missing] or 'none'}")
    notes = [n for n in nodes if n.get("$Type") == "Microflows$Annotation"]
    if not notes:
        print("  docstring (Rules 4/11): MISSING — no annotation on this microflow")

    print("\nCAPTIONS NOT DERIVABLE (left at default width)")
    undecided = [label(i) for i in layout
                 if nodes[i]["$Type"] == "Microflows$ActionActivity"
                 and rules.caption_of(nodes[i]) is None]
    print(f"  {undecided or 'none'}")

    def show_loops(container_nodes: list[dict], subtree: dict, trail: str, depth: int) -> None:
        """Print each loop's interior, recursing so nested loops are visible."""
        pad = "  " * depth
        for index, info in sorted(subtree["loops"].items()):
            children = container_nodes[index]["objectCollection"]["objects"]
            inner = info["tree"]["layout"]
            old = container_nodes[index]["size"]
            label_ = f"{trail}{index}"
            print(f"\n{pad}LOOP {label_} — container "
                  f"{old['width']}x{old['height']} -> {info['size'][0]}x{info['size'][1]}")
            for i in sorted(inner):
                before = children[i]["relativeMiddlePoint"]
                after = inner[i]
                kind = children[i]["$Type"].split("$", 1)[1]
                name = (rules.caption_of(children[i])
                        if kind == "ActionActivity" else None) or kind
                print(f"{pad}  {i:>3}  {name[:28]:28} ({before['x']},{before['y']}) "
                      f"-> ({after['x']},{after['y']})")
            was = {i: {"x": children[i]["relativeMiddlePoint"]["x"],
                       "y": children[i]["relativeMiddlePoint"]["y"],
                       "width": children[i]["size"]["width"],
                       "height": children[i]["size"]["height"]} for i in inner}
            print(f"{pad}  overlaps inside: {len(_overlaps(children, was, rules))} "
                  f"-> {len(_overlaps(children, inner, rules))}")
            show_loops(children, info["tree"], f"{label_}.", depth + 1)

    show_loops(nodes, tree, "node ", 0)

    print("\nPARAMETERS (Rule 3)")
    params = [n for n in nodes if n["$Type"] == "Microflows$MicroflowParameterObject"]
    start = next(n for n in nodes if n["$Type"] == "Microflows$StartEvent")
    for node, (px, py) in zip(params, rules.place_parameters(
            params, start, rules.origin_x, rules.origin_y)):
        old = node["relativeMiddlePoint"]
        print(f"  {node['name']:20} ({old['x']},{old['y']}) -> ({px},{py})")

    return 0


def _annotation_ops(rules: Rules, nodes: list[dict], flows: list[dict], tree: dict,
                    container: str, frames: dict, origin: tuple, ops: list) -> None:
    """Rule 14 — place annotations, and Rule 4 for the one that is a docstring."""
    targets = rules.annotation_targets(flows, container)

    start = next((n for n in nodes if n["$Type"] == "Microflows$StartEvent"), None)
    param = next((n for n in nodes
                  if n["$Type"] == "Microflows$MicroflowParameterObject"), None)
    if param is None:
        param = {"$Type": "Microflows$MicroflowParameterObject",
                 "size": {"width": 30, "height": 30}}

    # Only ONE annotation is the docstring. A flow can carry several unattached
    # ones, and placing them all at the docstring position simply restacks them —
    # which is the defect this rule exists to remove. The first takes the
    # docstring slot; the rest stack upward, clear of it.
    unattached = [i for i, n in enumerate(nodes)
                  if n.get("$Type") == "Microflows$Annotation" and i not in targets]
    docked: dict[int, tuple] = {}
    if start is not None and container == rules.TOP_LEVEL:
        ceiling = None
        for i in unattached:
            node = nodes[i]
            x, y, w, h = rules.place_annotation(node.get("caption") or "", start,
                                                rules.origin_x, rules.origin_y, param)
            if ceiling is not None:
                y = ceiling - rules.note_attached_gap - h // 2
            docked[i] = (x, y, w, h)
            ceiling = y - h // 2

    for i, node in enumerate(nodes):
        if node.get("$Type") != "Microflows$Annotation":
            continue

        if i in targets:
            target = frames.get(targets[i])
            if target is None:
                continue  # points at something we did not lay out
            x, y, w, h = rules.place_attached_annotation(node, target, frames,
                                                         container, origin)
        elif i in docked:
            x, y, w, h = docked[i]
        else:
            continue  # an unattached annotation inside a loop: leave it be

        base = f"{container}/objects/{i}"
        point = node["relativeMiddlePoint"]
        if (point["x"], point["y"]) != (x, y):
            ops.append({"path": f"{base}/relativeMiddlePoint",
                        "operation": {"type": "set", "value": {"x": x, "y": y}}})
        if node["size"] != {"width": w, "height": h}:
            ops.append({"path": f"{base}/size",
                        "operation": {"type": "set",
                                      "value": {"width": w, "height": h}}})


def _container_ops(rules: Rules, nodes: list[dict], flows: list[dict], tree: dict,
                   container: str, ops: list, frames: dict,
                   origin: tuple = (0, 0)) -> None:
    """Append operations for one container, then recurse into its loops.

    `flows` is always the microflow's single top-level flow array — loop children
    are wired through it too — so flow op paths stay /flows/<index>/... whatever
    container we are in. Node paths, by contrast, are container-relative.
    """
    layout = tree["layout"]

    for i, place in sorted(layout.items()):
        base = f"{container}/objects/{i}"
        before = nodes[i]["relativeMiddlePoint"]
        if (before["x"], before["y"]) != (place["x"], place["y"]):
            ops.append({"path": f"{base}/relativeMiddlePoint",
                        "operation": {"type": "set",
                                      "value": {"x": place["x"], "y": place["y"]}}})

        # A loop's extent comes from measuring its children, so it carries a new
        # height as well as a width; every other node keeps its height.
        loop = tree["loops"].get(i)
        want = ({"width": loop["size"][0], "height": loop["size"][1]} if loop
                else {"width": place["width"], "height": nodes[i]["size"]["height"]})
        if nodes[i]["size"] != want:
            ops.append({"path": f"{base}/size", "operation": {"type": "set", "value": want}})

    _annotation_ops(rules, nodes, flows, tree, container, frames, origin, ops)

    for i, loop in sorted(tree["loops"].items()):
        frame = frames[f"{container}/objects/{i}"]
        child_origin = (frame["x"] - frame["width"] // 2, frame["y"] - frame["height"] // 2)
        _container_ops(rules, nodes[i]["objectCollection"]["objects"], flows,
                       loop["tree"], rules.loop_container_path(i, container), ops,
                       frames, child_origin)

    for i, flow in enumerate(flows):
        src = rules._index_in(flow["origin"], container)
        dst = rules._index_in(flow["destination"], container)
        if src is None or dst is None or src not in layout or dst not in layout:
            continue
        span = layout[dst]["layer"] - layout[src]["layer"]
        origin_idx, dest_idx = rules.connection_indices(
            layout[src]["lane"], layout[dst]["lane"], span)
        if flow.get("originConnectionIndex") != origin_idx:
            ops.append({"path": f"/flows/{i}/originConnectionIndex",
                        "operation": {"type": "set", "value": origin_idx}})
        if flow.get("destinationConnectionIndex") != dest_idx:
            ops.append({"path": f"/flows/{i}/destinationConnectionIndex",
                        "operation": {"type": "set", "value": dest_idx}})

        # A skip connector gets an explicit downward bow so it clears the boxes
        # it passes under. Everything else must be reset to a straight line: a
        # bow inherited from the previous layout is not cleared by moving the
        # nodes, so leaving it alone re-draws the old curve between boxes the
        # formatter has just put in a straight line.
        from_lane, to_lane = layout[src]["lane"], layout[dst]["lane"]
        skip = from_lane == to_lane and span > 1
        rejoin = from_lane > to_lane
        if rejoin:
            # Dip below the lane being left, so the sweep clears the branch's own
            # activities, then rise into the merge. One bow step per lane climbed.
            depth = rules.skip_bow * (from_lane - to_lane)
        elif skip:
            depth = rules.skip_bow
        else:
            depth = 0
        want = {"width": 0, "height": depth}
        line = flow.get("line") or {}
        for side in ("originControlVector", "destinationControlVector"):
            have = line.get(side)
            # An unset vector already draws straight — only emit when it is set
            # to something, and to something other than what this layout wants.
            if have is None or have == want:
                continue
            if not depth and not (have.get("width") or have.get("height")):
                continue
            ops.append({"path": f"/flows/{i}/line/{side}",
                        "operation": {"type": "set", "value": dict(want)}})


def _emit_ops(path: Path) -> int:
    """Emit ped_update_document operations for a computed layout.

    Only differences are emitted — an operation that sets a value to what it
    already holds is noise in the diff and in Studio Pro's undo stack.
    """
    rules = Rules.load()
    doc = json.loads(Path(path).read_text(encoding="utf-8"))
    nodes, flows = doc["nodes"], doc["flows"]

    tree = rules.compute_layout_tree(nodes, flows)
    frames = rules.absolute_frames(nodes, tree)
    ops: list = []
    _container_ops(rules, nodes, flows, tree, rules.TOP_LEVEL, ops, frames)

    # Rule 3 — parameters sit outside the flow graph, and only at the top level.
    params = [(i, n) for i, n in enumerate(nodes)
              if n["$Type"] == "Microflows$MicroflowParameterObject"]
    start = next((n for n in nodes if n["$Type"] == "Microflows$StartEvent"), None)
    if params and start:
        placed = rules.place_parameters([n for _, n in params], start,
                                        rules.origin_x, rules.origin_y)
        for (i, node), (px, py) in zip(params, placed):
            point = node["relativeMiddlePoint"]
            if (point["x"], point["y"]) != (px, py):
                ops.append({"path": f"/objectCollection/objects/{i}/relativeMiddlePoint",
                            "operation": {"type": "set", "value": {"x": px, "y": py}}})

    json.dump(ops, sys.stdout, indent=1)
    loops = sum(1 for _ in tree["loops"])
    print(f"\n-- {len(ops)} operations for {doc['name']} ({loops} loop(s))", file=sys.stderr)
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--selftest", action="store_true", help="Check rules against known geometry")
    parser.add_argument("--dry-run", metavar="FILE", help="Compute a layout for a microflow JSON dump")
    parser.add_argument("--emit-ops", metavar="FILE", help="Emit ped_update_document operations")
    args = parser.parse_args()

    if args.selftest:
        return _selftest()
    if args.dry_run:
        return _dry_run(Path(args.dry_run))
    if args.emit_ops:
        return _emit_ops(Path(args.emit_ops))

    parser.print_help()
    return 0


if __name__ == "__main__":
    sys.exit(main())
