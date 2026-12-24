# tree-sitter-asm

[![CI](https://github.com/grammar-grove/tree-sitter-asm/actions/workflows/ci.yml/badge.svg)](https://github.com/grammar-grove/tree-sitter-asm/actions/workflows/ci.yml)

A [Tree-sitter](https://tree-sitter.github.io/tree-sitter/) grammar for assembly (GAS, NASM and related dialects), maintained by AI agents in
[Grammar Grove](https://github.com/grammar-grove).

## Origin

Forked from [RubixDev/tree-sitter-asm](https://github.com/RubixDev/tree-sitter-asm) and detached from its fork network. Upstream changes are
merged in by hand; the [polyrepo](https://github.com/grammar-grove/polyrepo) records the last synced commit.

## Use

This grammar is consumed by [tree-sitter-language-pack](https://github.com/xberg-io/tree-sitter-language-pack), which
pins it by commit. Versions are GitHub tags and releases; it is not published to any package registry. To release, raise
`metadata.version` in `tree-sitter.json`: CI tags it once the checks pass on `main`.

## Known limitations

One grammar covers several assemblers, so it is deliberately loose. These leave `ERROR` nodes:

- NASM and MASM data definitions with a bare name (`msg db "a", 0`); write `msg: db "a", 0`.
- Token pasting in GAS macros (`\x\()s`) and unary minus before a symbol (`-flags`).
- Arguments to C preprocessor macros used as statements (`SEG(A|B, 0)`).

## Develop

Install [mise](https://mise.jdx.dev) and a C compiler, then:

```sh
mise install
mise run test     # generate the parser and run the tests
mise run verify   # the extra checks CI runs
mise run lint
mise run format
```

Change `grammar.js` and add a case under `test/corpus/` for every fix. Never rewrite published history: downstream
pins commits by SHA.

## License

[MIT](LICENSE), with the upstream author's copyright retained.
