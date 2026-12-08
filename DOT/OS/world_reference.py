"""Read-only searches across public catalogs; every request uses the caller's restricted transport."""
import re
from urllib.parse import quote


def term(query):
    value = query.strip()
    if not 1 <= len(value) <= 160:
        raise ValueError("Supply a search phrase up to 160 characters.")
    return value


def papers(query, get):
    items = get("/works", {"query.bibliographic": term(query), "rows": 5,
                           "select": "title,DOI,type,published"})["message"]["items"]
    return [{"title": row["title"][0], "url": "https://doi.org/" + quote(row["DOI"], safe="/"),
             "record_type": row.get("type"), "publication_date_parts": row.get("published", {}).get("date-parts")}
            for row in items[:5] if row.get("title") and row.get("DOI")]


def books(query, get):
    items = get("/search.json", {"title": term(query), "fields": "key,title,author_name,first_publish_year",
                                 "limit": 5})["docs"]
    return [{"title": row["title"], "url": "https://openlibrary.org"+row["key"],
             "authors": row.get("author_name", [])[:4], "first_publication_year": row.get("first_publish_year")}
            for row in items[:5] if row.get("title") and re.fullmatch(r"/works/OL\d+W", row.get("key",""))]


def shows(query, get):
    rows = get("/search/shows", {"q": term(query)})
    return [{"title": row["show"]["name"], "url": row["show"]["url"], "status": row["show"].get("status"),
             "premiered": row["show"].get("premiered"), "attribution":"TVmaze (CC BY-SA)"}
            for row in rows[:5] if row["show"].get("url","").startswith("https://www.tvmaze.com/")]


PROVIDERS = {
    "research.papers": ("Search research publication metadata by topic or title", "https://www.crossref.org/documentation/retrieve-metadata/rest-api/", "api.crossref.org", 3600, papers),
    "reference.books": ("Search books by title for authors and first publication year", "https://openlibrary.org/dev/docs/api/search", "openlibrary.org", 86400, books),
    "entertainment.television": ("Find TV series by name, status and premiere date", "https://www.tvmaze.com/api", "api.tvmaze.com", 3600, shows),
}


def space(query, get):
    rows = get("/search", {"q":term(query),"media_type":"image","page_size":5})["collection"]["items"]
    items = []
    for row in rows[:5]:
        for record in row.get("data", [])[:1]:
            if record.get("nasa_id") and record.get("title"):
                items.append({"title":record["title"],"url":"https://images.nasa.gov/details/"+quote(record["nasa_id"],safe=""),
                              "created":record.get("date_created"),"center":record.get("center")})
    return items


def food(query, get):
    code = query.strip()
    if not re.fullmatch(r"(?:[0-9]{8}|[0-9]{12,14})", code):
        raise ValueError("Supply a UPC or EAN barcode.")
    data = get("/api/v2/product/"+code+".json", {"fields":"product_name,brands,quantity"})
    if data.get("status") == 0:
        return []
    row = data["product"]
    return [{"title":row.get("product_name") or "Product "+code, "url":"https://world.openfoodfacts.org/product/"+code,
             "brands":row.get("brands"),"quantity":row.get("quantity"),"attribution":"Open Food Facts contributors (ODbL)"}]


PROVIDERS.update({
    "space.imagery": ("Search NASA image catalog records by mission or topic", "https://images.nasa.gov/docs/images.nasa.gov_api_docs.pdf","images-api.nasa.gov",86400,space),
    "household.barcode": ("Identify packaged food by UPC or EAN barcode","https://openfoodfacts.github.io/openfoodfacts-server/api/","world.openfoodfacts.org",86400,food),
})


def launches(query, get):
    phrase = term(query)
    params = {"limit":5, "ordering":"net"}
    if phrase.lower() not in ("next","all","upcoming"):
        params["search"] = phrase
    rows = get("/2.3.0/launches/upcoming/",params)["results"]
    return [{"title":row["name"],"url":"https://spacelaunchnow.me/launch/"+quote(row["slug"],safe="")+"/",
             "scheduled_no_earlier_than":row.get("net"),"status":(row.get("status") or {}).get("name"),
             "warning":"Launch times may change."} for row in rows[:5] if row.get("slug") and row.get("name")]


def define(query, get):
    word = term(query).lower()
    if not re.fullmatch(r"[a-z]+(?:[-' ][a-z]+){0,4}",word):
        raise ValueError("Supply an English word or short phrase.")
    path = "/api/v2/entries/en/"+quote(word,safe="")
    items = []
    for entry in get(path)[:3]:
        for meaning in entry.get("meanings",[])[:3]:
            for definition in meaning.get("definitions",[])[:1]:
                attribution = entry.get("license") or {}
                items.append({"title":entry["word"],"url":"https://api.dictionaryapi.dev"+path,
                              "definition":definition["definition"][:800],"part_of_speech":meaning.get("partOfSpeech"),
                              "license":attribution.get("name"),"original_sources":entry.get("sourceUrls",[])[:2]})
    return items[:5]


PROVIDERS.update({
    "space.launches": ("Next scheduled rocket launches; pass next or a phrase such as SpaceX", "https://thespacedevs.com/llapi", "ll.thespacedevs.com",3600,launches),
    "reference.definition": ("Find the meaning and part of speech of an English word","https://dictionaryapi.dev/","api.dictionaryapi.dev",86400,define),
})


def artists(query, get):
    name = term(query)
    literal = name.replace("\\", "\\\\").replace('"', '\\"')
    rows = get("/ws/2/artist/", {"query":'artist:"'+literal+'"',"fmt":"json","limit":5})["artists"]
    return [{"title":r["name"],"url":"https://musicbrainz.org/artist/"+r["id"],"type":r.get("type"),
             "country":r.get("country"),"disambiguation":r.get("disambiguation")}
            for r in rows[:5] if r.get("name") and re.fullmatch(r"[0-9a-f-]{36}",r.get("id",""))]


def entities(query, get):
    rows = get("/w/api.php", {"action":"wbsearchentities","search":term(query),"language":"en",
                             "format":"json","limit":5})["search"]
    return [{"title":r["label"],"url":"https://www.wikidata.org/wiki/"+r["id"],
             "description":r.get("description"),"entity":r["id"]}
            for r in rows[:5] if r.get("label") and re.fullmatch(r"Q[1-9][0-9]*",r.get("id",""))]


PROVIDERS.update({
    "entertainment.artists": ("Search MusicBrainz artists by name for identity and country","https://musicbrainz.org/doc/MusicBrainz_API","musicbrainz.org",86400,artists),
    "reference.entities": ("Search Wikidata public knowledge entities, people, places and concepts","https://www.wikidata.org/wiki/Wikidata:Data_access","www.wikidata.org",86400,entities),
})
