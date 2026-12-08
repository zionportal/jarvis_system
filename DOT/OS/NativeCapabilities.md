# Jupiter native capabilities

Jarvis discovers capabilities from a paired laptop or phone voice room and runs the chosen Python function on Jupiter. Live weather, current news, personal memory and project boards retain their dedicated routes. A local sunrise calculation requires coordinates, a date and a time zone. It works offline and gives a calculated time.

## Use and verification

Ask “Jarvis, convert 68 degrees Fahrenheit to Celsius,” “How much RAM is free on Jupiter?” or “What is the monthly payment on a $12,000 loan at 6% over 36 months?” The payment covers principal and interest. To inspect supported file formats, see the catalog below. Stage files deliberately in `%LOCALAPPDATA%/DOT/capability-inbox` on Jupiter. Documents there may be returned to the paired owner's voice model. Use plain filenames.

Run the commands below from DOT/OS using the Python interpreter that starts voice_worker.py. The catalog shows actual input schemas, dependency availability, last successful use and last error. Each result includes timing, origin, success status and a structured payload.

```powershell
python native_registry.py --discover "convert temperature"
python native_registry.py --audit
python native_registry.py
python -m unittest discover -s tests -p "test_native*.py"
```

Core dependencies are in requirements.txt. Optional scientific and content profiles install into that same interpreter with the following commands.

```powershell
python -m pip install -r native-science-requirements.txt
python -m pip install -r native-content-requirements.txt
python -m pip check
```

The runner resolves registered IDs, validates inputs, and enforces a 64 KiB request limit and 20-second worker deadline with at most two concurrent executions per voice job process. Metadata in the local Brain records success time and sanitized failure status. Heavy libraries load in short-lived workers. File operations read the staging directory. Live sensor access, financial transactions, general shell execution and arbitrary path access are outside this registry.

## Implemented catalog

| Capability | Operation |
| --- | --- |
| `analytics.csv_profile` | Report staged CSV row, column and inconsistent row counts |
| `analytics.group_csv` | Sum, average and count a staged CSV numeric column by group |
| `astronomy.daylight` | Calculate local sunrise and sunset from coordinates, ISO date and IANA timezone. |
| `audio.wav_info` | Measure staged WAV duration, channels and sample rate |
| `database.inventory` | List local Jarvis brain tables without reading private records. |
| `dates.elapsed` | Count elapsed calendar days between ISO dates. |
| `dates.holiday` | Look up a public holiday for a date, country and optional subdivision. |
| `dates.interpret` | Resolve an English date phrase using an explicit reference date. |
| `desktop.apps` | List recognized running Jupiter desktop apps without window titles or process arguments. |
| `diagnostics.health` | Check Jupiter CPU, memory, disk, operating system and uptime information. |
| `documents.excerpt` | Read an excerpt of staged UTF-8 plain text or Markdown |
| `documents.sheet_profile` | Inspect staged XLSX sheet dimensions and sampled cell counts |
| `engineering.runtime` | Inspect the active Python implementation, version, platform tag and environment type. |
| `filesystem.checksum` | Compute SHA-256 of a staged content file |
| `finance.compound` | Project compound interest with a fixed annual percentage. |
| `finance.loan_payment` | Calculate monthly principal and interest payments for a fixed rate loan. |
| `geo.distance` | Calculate ellipsoidal distance and bearing between coordinates. |
| `graph.dependency_order` | Order tasks from prerequisite>dependent edges |
| `language.fuzzy_match` | Rank similar text candidates for a supplied query |
| `language.word_frequency` | Count frequent words in supplied text |
| `math.arithmetic` | Calculate decimal add, subtract, multiply or divide. |
| `math.integrate_samples` | Numerically integrate values at increasing sample positions. |
| `math.polynomial_derivative` | Differentiate polynomial coefficients listed in descending power order. |
| `ml.linear_regression` | Fit a least-squares line and predict one value. |
| `network.address` | Validate and classify a supplied IPv4 or IPv6 address offline. |
| `network.interfaces` | Inspect local network interface status and speed. |
| `optimization.quadratic` | Minimize a quadratic polynomial on a closed interval. |
| `qa.dependencies` | Inspect installed test, coverage and static checking package versions. |
| `robotics.adapters` | Check which hardware interface libraries are installed. |
| `scheduling.dispatcher` | Inspect queued, running and completed Codex background job counts. |
| `security.digest` | Calculate a SHA-256 integrity checksum for supplied non-secret UTF-8 text. |
| `statistics.describe` | Describe a numeric population including mean and spread. |
| `units.convert` | Convert named units including temperature and length. |
| `vision.image_info` | Inspect staged PNG or JPEG dimensions and format |
| `visualization.histogram` | Generate a compact histogram of supplied numbers |
| `web.links` | Extract absolute web links from supplied HTML without visiting them. |

## Remaining work

1. Add bounded PDF extraction and document generation with output ownership, size limits and recovery tests.
2. Add OCR and local speech transcription as optional profiles after benchmarking the chosen engine and model on Jupiter. Test a known recording end to end.
3. Add richer analysis, reports, predictive models, and chart evidence cards through the existing workbench.
4. Add named hardware adapters after identifying the devices, permitted actions and safe disconnect behavior. The current adapter check reports installed software.
5. Expand scheduling and desktop operations through existing authorized workflows. The native subsystem currently offers inspection.
6. Broaden discovery vocabulary and test routing with real spoken requests. Run the regression suite after dependency upgrades.

The gap audit checks registered foundations, missing libraries, voice bindings, prior failures and unexercised dispatch routes. Other operations in the original A–AB brief remain progressive work.
