"""Read fixed Qwen features on Jupiter using its installed llama.cpp Windows build."""
import ctypes as c
import hashlib
import msvcrt
import os
from pathlib import Path
import tempfile

import numpy as np

P, I, U, F, B = c.c_void_p, c.c_int32, c.c_uint32, c.c_float, c.c_bool
BIN = Path(os.environ["LOCALAPPDATA"]) / "DOT" / "llama-b13696"
DLL = BIN / "llama.dll"
SHA = "9aafb4935911a8062b510834ad44e6d66510e6ce720f8895c2e8c40f5a9d4591"
MODEL_SHA = "cc324af070c2ecbfd324a30884d2f951a7ff756aba85cb811a6ec436933bb046"

# ABI pinned to https://github.com/ggml-org/llama.cpp/blob/6530e17ae/include/llama.h
# Keep opaque groups at the runner defaults. Do not reuse these layouts on another build.

class Model(c.Structure):
    _fields_ = [('dev', P * 2), ('gpu_layers', I), ('modes', I * 4),
                ('options', P * 4), ('flags', B * 6)]


class Context(c.Structure):
    _fields_ = [('n_ctx', U), ('batch', U), ('ubatch', U), ('sequences', U * 4),
                ('threads', I), ('batch_threads', I), ('kind', I), ('rope', I),
                ('pool', I), ('attn', I * 2), ('scaling', F * 6), ('orig', U),
                ('callbacks', P * 2), ('kv', I * 2), ('cache', c.c_size_t),
                ('share', F), ('paths', P * 3), ('embed', B), ('flags', B * 5),
                ('samplers', P), ('n_samplers', c.c_size_t), ('other', P)]


class Batch(c.Structure):
    _fields_ = [('n', I), ('pointers', P * 6)]


def digest(path):
    with path.open('rb') as fh:
        return hashlib.file_digest(fh, 'sha256').hexdigest()


def encode(home, texts):
    model = home / 'LLM' / 'Qwen' / 'qwen2.5-coder-1.5b-instruct-q4_k_m.gguf'
    if tuple(map(c.sizeof, (Model, Context, Batch))) != (80, 184, 56) or digest(DLL) != SHA:
        raise RuntimeError('Unsupported llama.cpp build')
    if not 1 <= len(texts) <= 100 or any(not s.strip() or len(s) > 180 for s in texts):
        raise ValueError('Expected 1-100 short, synthetic commands')
    if digest(model) != MODEL_SHA:
        raise RuntimeError('Unexpected Qwen model')
    # Match the lock used by the installed Gemma, Qwen and BGE helpers.
    # Closing the file releases the lock even when inference fails.
    with (Path(tempfile.gettempdir()) / 'dot-gemma-generation.lock').open('a+b') as lock:
        lock.seek(0)
        try:
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError as exc:
            raise RuntimeError('Local model busy') from exc
        with os.add_dll_directory(str(BIN)):
            return _features(model, texts)


def _features(path, texts):
    ggml = c.CDLL(str(BIN / 'ggml.dll'))
    ggml.ggml_backend_load_all_from_path.argtypes = [c.c_char_p]
    ggml.ggml_backend_load_all_from_path.restype = None
    ggml.ggml_backend_load_all_from_path(str(BIN).encode())
    lib = c.CDLL(str(DLL))

    def call(name, result, *types):
        fn = getattr(lib, 'llama_' + name)
        fn.restype, fn.argtypes = result, types
        return fn

    init = call('backend_init', None)
    load = call('model_load_from_file', P, c.c_char_p, Model)
    start = call('init_from_model', P, P, Context)
    tokenize = call('tokenize', I, P, c.c_char_p, I, c.POINTER(I), I, B, B)
    convert = call('batch_get_one', Batch, c.POINTER(I), I)
    clear = call('memory_clear', None, P, B)
    decode = call('decode', I, P, Batch)
    vector = call('get_embeddings_ith', c.POINTER(F), P, I)
    model = ctx = None
    init()
    try:
        mp = call('model_default_params', Model)()
        mp.gpu_layers = 0
        model = load(str(path).encode(), mp)
        if not model:
            raise RuntimeError('Could not open Qwen')
        vocab = call('model_get_vocab', P, P)(model)
        length = call('model_n_embd_out', I, P)(model)
        if not vocab or length != 1536:
            raise RuntimeError('Unexpected feature width')
        cp = call('context_default_params', Context)()
        cp.n_ctx = cp.batch = cp.ubatch = 128
        cp.threads = cp.batch_threads = 4
        cp.embed, cp.pool = True, 0
        ctx = start(model, cp)
        if not ctx:
            raise RuntimeError('Could not open feature context')
        mem = call('get_memory', P, P)(ctx)
        if not mem:
            raise RuntimeError('No model memory')
        result = []
        tokens = (I * 128)()
        for text in texts:
            raw = text.encode()
            size = tokenize(vocab, raw, len(raw), tokens, len(tokens), False, False)
            if not 0 < size <= len(tokens):
                raise ValueError('Invalid token count')
            clear(mem, True)
            if decode(ctx, convert(tokens, size)):
                raise RuntimeError('Qwen inference failed')
            reps = []
            for pos in range(size):
                row = vector(ctx, pos)
                if not row:
                    raise RuntimeError('Missing token embedding')
                reps.append(np.ctypeslib.as_array(row, shape=(length,)).copy())
            result.append(np.concatenate([np.mean(reps, axis=0), reps[-1]]))
        matrix = np.stack(result)
        norms = np.linalg.norm(matrix, axis=1, keepdims=True)
        if not np.isfinite(norms).all() or (norms <= 0).any():
            raise ValueError('Bad Qwen embedding')
        return matrix / norms
    finally:
        if ctx:
            call('free', None, P)(ctx)
        if model:
            call('model_free', None, P)(model)
        call('backend_free', None)()
