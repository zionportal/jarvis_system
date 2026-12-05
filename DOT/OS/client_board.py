"""Read-only Kyle portfolio fixture used by the personal Workbench."""
import json
from pathlib import Path

PROJECTS = Path(__file__).resolve().parents[2] / "Pantheon" / "Stewardship" / "Kyle Konet" / "Projects"
PRIORITY = "Roy Boyd Law"
REASON = "Test priority: review the upcoming scheduled posts for repeated copy before publication."


def portfolio():
    projects = []
    for folder in sorted(PROJECTS.iterdir(), key=lambda path: path.name.casefold()):
        if not folder.is_dir() or not (folder / "AGENTS.md").is_file():
            continue
        reviews = folder / "Deliverables and Reviews"
        files = sorted(reviews.rglob("*.md"), key=lambda p: p.stat().st_mtime, reverse=True)
        items = [["Project", folder.name]]
        if folder.name == PRIORITY:
            items.append(["Review next · Test", REASON.removeprefix("Test priority: ").capitalize()])
        items.extend(["Project record", p.stem] for p in files[:3])
        projects.append({"name": folder.name, "items": items})
    return projects


class ClientBoard:
    def __init__(self):
        self.projects = []
        self.selected = ""
        self.active = False

    async def apply(self, action, name, publish):
        if action == "clear":
            await publish(b"board:clear")
            self.active = False
            self.selected = ""
            return "Cleared Ava's canvas. Continue the conversation."
        if action in ("show", "back") or not self.projects:
            self.projects = portfolio()
        names = [p["name"] for p in self.projects]
        if not names:
            return "Kyle's project folders are unavailable."
        if action == "priority":
            name = PRIORITY
        elif action == "open":
            name = name.strip() or self.selected
            matches = [n for n in names if name and name.casefold() in n.casefold()]
            if len(matches) != 1:
                return "Ask which project folder to open."
            name = matches[0]
        elif action in ("show", "back"):
            name = ""
        else:
            return "Choose show, priority, open, back, or clear."
        if name and name not in names:
            return "That project is unavailable."
        payload = dict(action=action, selected=names.index(name) if name else -1, projects=self.projects)
        await publish(("board:"+json.dumps(payload)).encode())
        self.active = True
        self.selected = name
        if action == "priority":
            return PRIORITY + ". " + REASON
        if action == "open":
            return "Opened " + name + ". " + json.dumps(self.projects[names.index(name)]["items"])
        return "Showing Kyle Konet and these project folders: " + ", ".join(names)
