"""Bounded read-only operations on explicitly staged local files."""
import csv
import hashlib
import io
import os
import re
import stat
import wave
from collections import Counter
from graphlib import TopologicalSorter
from pathlib import Path

INBOX = Path(os.environ["LOCALAPPDATA"]) / "DOT" / "capability-inbox"


def _input(name, extensions):
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9 _-]{0,80}\.[A-Za-z0-9]{1,5}", name):
        raise ValueError("Use a staged filename only")
    path = INBOX / name
    if path.suffix.lower() not in extensions or path.is_reserved():
        raise ValueError("Unsupported file type")
    for part in (path, INBOX, *INBOX.parents):
        if part.lstat().st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT:
            raise ValueError("Linked paths are unsupported")
    with path.open("rb") as stream:
        info = os.fstat(stream.fileno())
        if info.st_nlink != 1 or info.st_size > 4_000_000:
            raise ValueError("Use an unlinked file under 4 MB")
        raw = stream.read(4_000_001)
    if len(raw) > 4_000_000:
        raise ValueError("Input too large")
    return raw


def profile_csv(name: str):
    rows = csv.reader(io.StringIO(_input(name, {".csv"}).decode("utf-8-sig")))
    header = next(rows, [])
    count = uneven = 0
    for row in rows:
        count += 1
        uneven += len(row) != len(header)
    return dict(columns=len(header), records=count, inconsistent_width=uneven)


def document_excerpt(name: str):
    raw = _input(name, {".txt", ".md"})
    return dict(excerpt=raw.decode("utf-8-sig")[:3000], bytes=len(raw))


def image_info(name: str):
    from PIL import Image
    with Image.open(io.BytesIO(_input(name, {".png", ".jpg", ".jpeg"}))) as image:
        return dict(format=image.format, width=image.width, height=image.height, mode=image.mode)


def audio_info(name: str):
    with wave.open(io.BytesIO(_input(name, {".wav"}))) as audio:
        return dict(channels=audio.getnchannels(), rate_hz=audio.getframerate(),
                    seconds=audio.getnframes()/audio.getframerate())


def words(text: str):
    if len(text)>32000:
        raise ValueError("Text exceeds 32000 characters")
    return dict(frequencies=Counter(re.findall(r"[^\W_]+",text.casefold())).most_common(30))


def dependencies(edges: list[str]):
    """Each edge is prerequisite>dependent."""
    if len(edges)>500:
        raise ValueError("Too many dependencies")
    graph=TopologicalSorter()
    for edge in edges:
        if len(edge)>150 or edge.count(">")!=1:
            raise ValueError("Use prerequisite>dependent")
        before,after=edge.split(">")
        graph.add(after,before)
    return dict(order=list(graph.static_order()))


def histogram(values: list[float]):
    import math
    if not 1<=len(values)<=10000 or not all(math.isfinite(v) for v in values):
        raise ValueError("Use 1-10000 finite numbers")
    low,high=min(values),max(values)
    width=(high-low)/10
    bins=[0]*10 if width else [0]
    for value in values:
        bins[min(9,int((value-low)/width)) if width else 0]+=1
    return dict(lower=low,upper=high,counts=bins,chart="".join("▁▂▃▄▅▆▇█"[round(7*n/max(bins))] for n in bins))


def checksum(name: str):
    raw=_input(name,{".csv",".txt",".md",".png",".jpg",".wav",".jpeg"})
    return dict(bytes=len(raw),sha256=hashlib.sha256(raw).hexdigest())


TOOLS=[
 ("analytics.csv_profile","Report staged CSV row, column and inconsistent row counts",profile_csv),
 ("documents.excerpt","Read an excerpt of staged UTF-8 plain text or Markdown",document_excerpt),
 ("vision.image_info","Inspect staged PNG or JPEG dimensions and format",image_info),
 ("audio.wav_info","Measure staged WAV duration, channels and sample rate",audio_info),
 ("language.word_frequency","Count frequent words in supplied text",words),
 ("graph.dependency_order","Order tasks from prerequisite>dependent edges",dependencies),
 ("visualization.histogram","Generate a compact histogram of supplied numbers",histogram),
 ("filesystem.checksum","Compute SHA-256 of a staged content file",checksum)]
DEPENDENCIES={"vision.image_info":["PIL"]}

def sheet_profile(name: str, sheet: str):
    """Inspect up to 500 rows and 40 columns. Never evaluate workbook formulas."""
    import zipfile
    import openpyxl
    from defusedxml.ElementTree import fromstring
    raw = _input(name, {".xlsx"})
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        entries = archive.infolist()
        if len(entries)>200 or sum(e.file_size for e in entries)>4_000_000:
            raise ValueError("Workbook exceeds expanded size limits")
        for e in entries:
            if e.filename.lower().endswith((".xml",".rels")):
                fromstring(archive.read(e), forbid_dtd=True)
    book = openpyxl.load_workbook(io.BytesIO(raw),read_only=True,data_only=True,keep_links=False)
    try:
        ws=book[sheet]
        rows=ws.iter_rows(min_row=1,max_row=min(ws.max_row or 500,500),
                          max_col=min(ws.max_column or 40,40),values_only=True)
        cells=numeric=0
        for row in rows:
            cells+=sum(v is not None for v in row)
            numeric+=sum(type(v) in (int,float) for v in row)
        return dict(sheet=sheet,declared_rows=ws.max_row,declared_columns=ws.max_column,
                    sampled_nonempty=cells,sampled_numeric=numeric)
    finally:
        book.close()


def group_csv(name: str, group: str, amount: str):
    import pandas as pd
    import math
    if group==amount:
        raise ValueError("Choose separate grouping and numeric columns")
    frame=pd.read_csv(io.BytesIO(_input(name,{".csv"})),usecols=[group,amount],nrows=10001,
                      dtype={group:"string"},keep_default_na=False)
    if len(frame)>10000 or frame[group].nunique()>100:
        raise ValueError("Use up to 10000 rows and 100 groups")
    frame[amount]=pd.to_numeric(frame[amount],errors="raise").astype(float)
    if not all(map(math.isfinite,frame[amount])):
        raise ValueError("Values must be finite")
    totals=frame.groupby(group)[amount].agg(["size","sum","mean"])
    if not all(map(math.isfinite,totals["sum"])):
        raise ValueError("Aggregate exceeds numeric limits")
    return dict(groups=[dict(group=str(k),count=int(r["size"]),total=float(r["sum"]),mean=float(r["mean"]))
                        for k,r in totals.iterrows()])


def fuzzy_match(query: str, candidates: list[str]):
    from rapidfuzz import fuzz, process, utils
    if not query or len(query)>200 or len(candidates)>200 or any(len(c)>200 for c in candidates):
        raise ValueError("Use up to 200 candidates of up to 200 characters")
    matches=process.extract(query,candidates,scorer=fuzz.ratio,processor=utils.default_process,limit=5)
    return dict(matches=[dict(text=text,score=round(score,2)) for text,score,_ in matches])


TOOLS += [
    ("documents.sheet_profile","Inspect staged XLSX sheet dimensions and sampled cell counts",sheet_profile),
    ("analytics.group_csv","Sum, average and count a staged CSV numeric column by group",group_csv),
    ("language.fuzzy_match","Rank similar text candidates for a supplied query",fuzzy_match),
]
DEPENDENCIES.update({"documents.sheet_profile":["openpyxl","defusedxml"],
                     "analytics.group_csv":["pandas"],"language.fuzzy_match":["rapidfuzz"]})
