# Reference and discovery sources

Verified on Jupiter on December 7, 2026. Public read-only requests succeeded without credentials. Research, library, television and space searches each returned five linked records. A food barcode lookup returned one product. Four fixture regression tests passed.

| Source | Use and limits |
| --- | --- |
| [Crossref](https://www.crossref.org/documentation/retrieve-metadata/rest-api/) | Bibliographic records include DOI and deposited publication dates. Record type alone does not establish peer review. Public pool limits can change. Avoid bulk requests. |
| [Open Library](https://openlibrary.org/dev/docs/api/search) | Search work titles for authors and first publication year. Catalog metadata can combine editions. Use low-volume queries and caching. |
| [TVmaze](https://www.tvmaze.com/api) | Show metadata carries attribution and CC BY-SA terms. Observe rate-limit responses. Premiere dates are distinct from upcoming episode dates. |
| [NASA Images](https://images.nasa.gov/docs/images.nasa.gov_api_docs.pdf) | Search the image catalog with creation date and source center. Links lead to original catalog records. Check individual asset credits and rights before reuse. |
| [Open Food Facts](https://openfoodfacts.github.io/openfoodfacts-server/api/) | Lookup a specific barcode. Contributor data uses ODbL terms and can be incomplete. Check package labels for safety-sensitive decisions. |
| [Launch Library 2](https://thespacedevs.com/llapi) | Anonymous upcoming launch records. Keep an hourly cache and respect the provider's restricted public throttle. NET timestamps are provisional. Verified a scheduled launch returned for “next.” |
| [Free Dictionary API](https://dictionaryapi.dev/) | English definitions with available record-specific license and original source links. Missing entries may return 404. Verified the word “curious.” |
| [MusicBrainz](https://musicbrainz.org/doc/MusicBrainz_API) | Artist metadata. Use an identifiable User-Agent, at most one request per second and review commercial service terms before commercial use. Live smoke returned HTTP 503; adapter presently unverified live. |
| [Wikidata](https://www.wikidata.org/wiki/Wikidata:Data_access) | Read-only English label search over CC0 structured entities. Results distinguish people, places and concepts by Q ID. Live smoke resolved Cyprus. |
