# Local developer checks on Jupiter

Use these optional experiments to shortlist existing regression suites or review synthetic command examples. They run offline on Windows. AI Studio does not call them. They cannot authorize, run or save a command.

## What was trained

- `bge` learns to rank eight suites from a short English issue report. Inspect both suggestions, then choose the relevant tests yourself.
- `qwen` learns to classify seven kinds of campaign command examples using the mean and final token representations from the installed Qwen coder, together with word features. `null` labels an unsupported command. The label is a suggestion for a developer writing a test.
- `words` fits the same command task without starting a language model. Prefer this inexpensive comparison for small experiments. The application parser is authoritative for current behavior. Reviewers determine the intended behavior.

Each classifier fits a regularized linear layer using the training split. Existing BGE and Qwen weights stay frozen. The exercises do not fine-tune the text generator or measure general programming ability. The separate development split informed revisions. The evaluation split contains additional synthetic examples, including familiar phrasing with new prefixes. Use fresh examples for future evaluations if these results guide more changes.

## Running the checks

Use the trusted `DOT/OS` checkout on Jupiter, with its existing BGE environment and local Qwen model. From this directory, set `DOT_OS` to that checkout. Use only reviewed synthetic data. The native Qwen binding is specific to the installed 64-bit Windows [llama.cpp build](https://github.com/ggml-org/llama.cpp/blob/6530e17ae/include/llama.h). It refuses a mismatched DLL or model. Recheck the API layout before updating the version. The native helpers share a lock with Gemma. If another job holds it, let that job finish first.

```powershell
$env:DOT_OS = Join-Path $env:USERPROFILE 'OneDrive\Desktop\DOT\OS'
$env:OPENBLAS_NUM_THREADS = '1'
$localPython = Join-Path $env:DOT_OS 'local_embeddings\.venv\Scripts\python.exe'
& $localPython -B assist.py train words
& $localPython -B assist.py train bge
& $localPython -B assist.py train qwen
'The video download ends early.' | & $localPython -B assist.py suggest bge
'Ava, could you gather the board?' | & $localPython -B assist.py suggest words
node ../test_campaign_commands.js
```

Training writes small numerical files under `%LOCALAPPDATA%\AI-Studio\local-models`. Only the chosen training set determines the cache name for each helper. No examples are pulled from live accounts. No weights are deployed. Use `node ../test_campaign_commands.js` to check all reviewed labels against the actual parser, independently of the models.

## Results on Jupiter

The baseline ranks labels by mean similarity to their training examples. Values count correct first choices on the evaluation split.

| Task | Training examples | Mean similarity | Fitted layer |
| --- | ---: | ---: | ---: |
| BGE suite selection | 61 | 14/16 | 14/16 |
| Qwen with word features | 60 | 18/21 | 21/21 |
| Word features only | 60 | 20/21 | 21/21 |

BGE's top two included the selected suite in 15 of 16 cases. The mean baseline included it in 16 of 16. Keep both suggestions advisory. The command set is small and only covers expanding, gathering, showing sources or plans, saving, cancelling and a few refusals. It does not test microphone recognition. Unrecognized requests can still get an incorrect label.

For free-form coding help, short examples worked more reliably with the separate Qwen CLI. A longer request failed the helper's output-format check. Review the proposed code, verify dates independently and run the normal tests. Never pipe generated text into a shell or copy a predicted action into a live workflow.
