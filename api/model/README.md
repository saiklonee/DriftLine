# The search model

`all-MiniLM-L6-v2-q8.onnx` turns a text into 384 numbers, so that texts with a similar meaning get
similar numbers. `vocab.txt` is the list of word pieces that it knows. See `docs/STAGE-6.md`.

Both files are the model [sentence-transformers/all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2)
by Nils Reimers and Iryna Gurevych, which builds on MiniLM by Microsoft. They are not changed by us, and
come from the npm package `@clay-design-system/embeddings` 0.24.1. Licence: Apache 2.0, see `LICENSE`.

SHA-256 of the model: `afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1`
