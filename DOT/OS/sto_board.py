"""Build a spoiler-limited captain's log from excerpts spoken by the player."""
import json
import os
import re
import tempfile
from pathlib import Path

import brain

SCOPE = "gaming/star-trek-online"
FIELDS = ("Mission", "Location", "People", "Objective")


def words(text):
    return " ".join(re.findall(r"\w+", text.casefold()))


def update(previous, transcript, report, mission="", location="", people="", objective=""):
    if not words(report) or len(report)>600 or (" "+words(report)+" ") not in (" "+words(transcript)+" "):
        raise ValueError("Use an exact excerpt from the player's latest mission update.")
    fields = dict(zip(FIELDS,(mission,location,people,objective)))
    for text in fields.values():
        if text and (len(text)>160 or not words(text) or (" "+words(text)+" ") not in (" "+words(report)+" ")):
            raise ValueError("Use only details explicitly spoken in the update.")
    prior = previous or {}
    if mission and prior.get("Mission") and words(mission)!=words(prior["Mission"]):
        prior = {}
    result = {k:v for k,v in prior.items() if k in FIELDS}
    result.update({k:v.strip() for k,v in fields.items() if v.strip()})
    log = prior.get("log",[])
    result["log"] = (log if log and log[-1]==report else log+[report])[-8:]
    return result


def cards(record):
    def card(name,preview,items):
        return dict(name=name,preview=preview,source="Captain's log",items=items)
    log=record["log"]
    result=[card("Mission progress",record.get("Mission",log[-1]),[["Last reported",log[-1]]])]
    for name in FIELDS[1:]:
        if record.get(name):
            result.append(card(name,record[name],[["You reported",record[name]]]))
    if len(log)>1:
        result.append(card("Recap",log[-1],[["Reported progress",s] for s in log]))
    return result


def mirror(record):
    folder=brain.ROOT/"gaming"/"star-trek-online"
    folder.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w",encoding="utf-8",dir=folder,delete=False) as f:
        json.dump(record,f,ensure_ascii=False,indent=2)
    os.replace(f.name,folder/"checkpoint.json")
