"""Where the hub runs one ask (item_344): inline, a supervised repo session, a background run or a mission.

Pure functions over the ask text plus the facts the CLI looks up (project, Logics status). `crow route`
prints the one line the hub states before it starts the route; `crow dispatch` uses outward_asks to refuse
a background run whose prompt asks for a push, merge, mail, Teams post or int/prod action.
Each route also names the role it puts on and that role's default model (item_434, runbooks/agent-roles.md)."""
import re

import crow_lib

INLINE, SESSION, BACKGROUND, MISSION = "inline", "session", "background", "mission"
# Which kind when (item_426, runbooks/which-kind-when.md): Butler's three tests in order.
KIND_TESTS = ("talk now or an owner-gated action: session; a Ready item or a runbook: background run; "
              "otherwise (a plan, research or a report): mission")

# An ask for an action only the owner can approve (CLAUDE.md autonomy table). Matched per sentence.
OUTWARD = {
    "push": re.compile(r"\bgit\s+push\b|\bforce[- ]push|\bpush(?:es|ing)?\s+(?:it|this|that|them|the\s+\w+|"
                       r"to\s+\S+|origin|upstream|main|master|branch)\b", re.IGNORECASE),
    "merge": re.compile(r"\bgit\s+merge\b|\b(?:gh\s+pr|glab\s+mr)\s+merge\b|\bmerge\s+(?:the\s+|this\s+|my\s+|it\s+"
                        r"(?:in)?to\s+)?(?:mr|pr|merge request|pull request|branch)\b|\bmerge\s+(?:\S+\s+)?(?:in)?to\s+"
                        r"(?:main|master)\b", re.IGNORECASE),
    "mail": re.compile(r"\b(?:send|reply|forward|answer)\b[^.]{0,30}\b(?:e-?mails?|mails?)\b|\b(?:e-?mail|mail)\s+"
                       r"(?:it|them|him|her|the\s+\w+)\s+to\b", re.IGNORECASE),
    "teams": re.compile(r"\b(?:post|send|message|reply|announce)\b[^.]{0,40}\b(?:on|in|to)\s+teams\b", re.IGNORECASE),
    "int/prod": re.compile(r"\b(?:deploy|apply|release|roll\s*out|migrate|restart|terraform|tofu|scale)\b[^.]{0,40}"
                           r"\b(?:on|to|in)\s+(?:int|prod|production|integration|staging)\b|\b(?:int|prod)\s+"
                           r"(?:deploy|infra|release|rollout)\b", re.IGNORECASE),
}
# A sentence that forbids or gates the action is a rule, not an ask ("no push", "push needs the owner's OK").
_NEGATED = re.compile(r"\b(?:no|not|never|nor|without|don't|dont|do\s+not|cannot|can't|refuse[sd]?|forbidden|"
                      r"denied|deny|unavailable|need(?:s)?\s+(?:the\s+)?owner|owner's\s+(?:own\s+)?ok|approval)\b", re.IGNORECASE)
_SENTENCE = re.compile(r"(?<=[.!?])\s+|\n+")

_LOOKUP = re.compile(r"^\s*(?:what|where|which|who|when|why|how|is|are|does|did|do|can|show|list|find|look\s+up|"
                     r"check|status|summari[sz]e|tell\s+me|explain|count|read)\b|\?\s*$", re.IGNORECASE)
_CHANGE = re.compile(r"\b(?:build|implement|add|change|fix|refactor|rewrite|redesign|design|write|create|update|"
                     r"rename|delete|remove|migrate|port|wire)\b", re.IGNORECASE)
_SMALL = re.compile(r"\b(?:typo|one[- ]line|one[- ]liner|small\s+fix|tiny|bump|wording)\b", re.IGNORECASE)
_BACK_AND_FORTH = re.compile(r"\b(?:design|redesign|architecture|ux|ui|layout|look|visual|options?|propos\w*|decid\w*|"
                             r"pick|choose|review\s+threads?|threads|address\s+the\s+review|mr|pr|merge request|"
                             r"pull request|spec|plan|brainstorm|explore|prototype|debug|investigat\w*)\b", re.IGNORECASE)
# A plan, research or report: answered from the Inbox over time (item_426).
_MISSION = re.compile(r"\b(?:plan|planning|roadmap|research|report|audit|study|survey|compare|comparison|benchmark|"
                      r"write[- ]?up|analy[sz]e|analysis|assess\w*|evaluat\w*)\b", re.IGNORECASE)
# The owner wants to talk it through now: a live session, never a mission.
_NOW = re.compile(r"\b(?:now|right away|with me|together|live|walk me through|let'?s|pair)\b", re.IGNORECASE)
_REF = re.compile(r"\b(item|task|req)_(\d+)\b", re.IGNORECASE)
READY = ("ready", "in progress")

# Roles and default models (item_434). Role cards: runbooks/agent-roles.md. Background runs take the model of their
# dispatch kind and profile; missions the model of their kind file (share/kinds).
CHIEF, PLANNER, BUILDER, REVIEWER, DESIGNER = "chief of staff", "planner", "builder", "reviewer", "designer"
ROLE_MODELS = {CHIEF: "opus", PLANNER: "opus", DESIGNER: "opus", REVIEWER: "opus"}
MISSION_MODELS = {"plan": "opus", "research": "opus", "design": "opus", "review": "opus", "write": "sonnet"}
# Mech work (named files, mechanical edits) runs on Sonnet; a bug without a known cause or a design call stays on Opus.
_MECH = re.compile(r"\b(?:clean\s*up|cleanup|tidy|rename|wire|wiring|flag|recordings?|bump|typo|one[- ]line|"
                   r"wording|delete|remove)\b", re.IGNORECASE)
_HARD = re.compile(r"\b(?:debug|investigat\w*|why|cause|crash\w*|bug|design|redesign|architecture|decid\w*|"
                   r"options?|unknown|flaky)\b", re.IGNORECASE)
_REVIEW = re.compile(r"\b(?:review|self[- ]review|code[- ]review|threads?)\b", re.IGNORECASE)
_SELF_REVIEW = re.compile(r"\bself[- ]review\b", re.IGNORECASE)
_DESIGN = re.compile(r"\b(?:design|redesign|ux|ui|layout|visual|mockups?)\b", re.IGNORECASE)
_RESEARCH = re.compile(r"\b(?:research|study|survey|compare|comparison|benchmark|analy[sz]e|analysis|audit|"
                       r"assess\w*|evaluat\w*)\b", re.IGNORECASE)
_WRITE = re.compile(r"\b(?:report|write[- ]?up)\b", re.IGNORECASE)
_PLAN = re.compile(r"\b(?:plan|planning|roadmap)\b", re.IGNORECASE)


def _sentences(text):
    return [s for s in _SENTENCE.split(text or "") if s.strip()]


def outward_asks(text, personal=False):
    """Owner-gated actions the text asks for, in OUTWARD order: push, merge, mail, teams, int/prod.
    Sentences that forbid or gate the action ("no push", "push needs the owner's OK") are rules and do not count.
    personal: a personal repo may merge without the owner (CLAUDE.md autonomy), so merge is not gated there."""
    found = []
    for s in _sentences(text):
        if _NEGATED.search(s):
            continue
        for kind, pat in OUTWARD.items():
            if kind not in found and pat.search(s):
                found.append(kind)
    return [k for k in OUTWARD if k in found and not (personal and k == "merge")]


def logics_ref(text):
    """First Logics id named in the text (item_344), or ""."""
    m = _REF.search(text or "")
    return f"{m.group(1).lower()}_{int(m.group(2)):03d}" if m else ""


def _build_kind(ask):
    """(kind, profile) a builder gets: the mech profile for mechanical edits, plain build otherwise
    (runbooks/agent-roles.md)."""
    return "build", "mech" if _MECH.search(ask) and not _HARD.search(ask) else ""


def role_model(route, ask, personal=False):
    """{role, kind, profile, model, model_id}: the role a route puts on for this ask and its default model.

    kind is the dispatch kind of a background run (build, review) or the mission kind, "" otherwise.
    personal: the project is personal (the reviewer card runs a personal self-review on Sonnet)."""
    kind = profile = ""
    if route == INLINE:
        role, model = CHIEF, ROLE_MODELS[CHIEF]
    elif route == BACKGROUND:
        kind, profile = ("review", "") if _REVIEW.search(ask) and not _CHANGE.search(ask) else _build_kind(ask)
        role, model = (REVIEWER if kind == "review" else BUILDER), crow_lib.kind_settings(kind, profile)["model"]
    elif route == MISSION:
        kind = ("design" if _DESIGN.search(ask) else "research" if _RESEARCH.search(ask)
                else "write" if _WRITE.search(ask) and not _PLAN.search(ask)
                else "review" if _REVIEW.search(ask) else "plan")
        role = DESIGNER if kind == "design" else REVIEWER if kind == "review" else PLANNER
        model = MISSION_MODELS[kind]
    elif _REVIEW.search(ask):
        role = REVIEWER
        model = "sonnet" if personal and _SELF_REVIEW.search(ask) else ROLE_MODELS[REVIEWER]
    elif _DESIGN.search(ask):
        role, model = DESIGNER, ROLE_MODELS[DESIGNER]
    else:
        role, model = BUILDER, crow_lib.kind_settings(*_build_kind(ask))["model"]
    return {"role": role, "kind": kind, "profile": profile, "model": model, "model_id": crow_lib.model_id(model)}


def decide(ask, project="", hub=False, ref="", ref_status="", runbook="", unlanded_branch="", personal=False):
    """{route, project, ref, outward, why, role, kind, model, line} for one ask.

    project: registered project the ask is about ("" for none); hub: that project is the hub repo itself.
    ref/ref_status: Logics doc the ask builds and its Status. runbook: a runbook the run follows.
    unlanded_branch: a branch already holding unlanded work for ref (the run continues there).
    personal: the project is personal (role_model). model is the exact id the route passes with --model."""
    outward = outward_asks(ask)
    ready = ref and ref_status.lower() in READY
    scoped = bool(ready or runbook)
    why = ""
    if _LOOKUP.search(ask) and not _CHANGE.search(ask) and not ready:
        route, why = INLINE, "lookup"
    elif scoped and not outward:
        route = BACKGROUND
        why = f"{ref} is {ref_status}" if ready else f"follows runbook {runbook}"
        why += ", no owner decision or owner-gated action expected"
        if unlanded_branch:
            why += f"; continues on branch {unlanded_branch} (--cwd its worktree)"
    elif _MISSION.search(ask) and not (outward or _NOW.search(ask) or _SMALL.search(ask)):
        route, why = MISSION, "a plan, research or report: answered from the Inbox over time, no live talk"
    elif not project or hub:
        route = INLINE
        why = "hub-owned work" if not project else "cr-0w work is built in the hub session"
        if scoped and outward:
            why += f"; needs {', '.join(outward)}: owner OK first"
    elif _SMALL.search(ask) and not _BACK_AND_FORTH.search(ask) and not outward:
        route, why = INLINE, f"small fix (run `crow work {project}` first)"
    else:
        route = SESSION
        reasons = []
        if outward:
            reasons.append(f"needs {', '.join(outward)}: owner OK")
        if _BACK_AND_FORTH.search(ask):
            reasons.append("expects back-and-forth or owner decisions")
        if ref and not ready:
            reasons.append(f"{ref} is {ref_status or 'not found'}, not ready")
        why = "; ".join(reasons) or "repo work beyond a small fix"
    who = role_model(route, ask, personal)
    return {"route": route, "project": project, "ref": ref, "outward": outward, "why": why,
            "role": who["role"], "kind": who["kind"], "profile": who["profile"], "model": who["model_id"],
            "line": line(route, project, ref, why, who)}


def line(route, project, ref, why, who=None):
    """The one line the hub states before starting the route, with the role and its model when who is given."""
    if route == BACKGROUND:
        head = f"Route: background run in {project or 'cr-0w'}" + (f" on {ref}" if ref else "")
    elif route == MISSION:
        head = f"Route: mission in {project or 'cr-0w'} (crow mission new)"
    elif route == SESSION:
        head = f"Route: supervised session in {project} (crow handoff)"
    else:
        head = "Route: inline in the hub"
    if who:
        head += f", {who['role']}" + (f" (kind {crow_lib.kind_label(who['kind'], who.get('profile'))})" if who.get("kind") else "") + f" on {who['model_id']}"
    return f"{head}: {why}."


def doc_status(text):
    """The `> Status:` value of a Logics doc, or ""."""
    m = re.search(r"^>\s*Status:\s*(.+?)\s*$", text or "", re.MULTILINE)
    return m.group(1) if m else ""
