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

One grammar covers several assemblers, so it is deliberately loose. These leave `ERROR` nodes or a wrong tree:

- A preprocessor or assembler macro written before an instruction: nothing tells it apart from the instruction itself,
  so `A bic r0, r1` is read as a data definition and `A(x) bic r0, r1` is an error.
- SuperH `@r1` operands and `!` comments, which clash with the ARM `@` comment and writeback.
- A C preprocessor macro used as a statement is only read when its name is in capitals, as `SEG(A|B, 0)`; a lowercase
  one looks like an instruction with a parenthesised operand.
- `.macro` parameters separated by spaces, and a `#` immediate with a space inside its arithmetic in a memory operand
  (`[r1, #4 * N]`): a space also separates operands in some of the dialects.
- NASM `%if` expressions with operators (`%if X == 1`), `%%` local labels and a parameter used as a label (`%1:`);
  [tree-sitter-nasm](https://github.com/grammar-grove/tree-sitter-nasm) is the grammar for NASM sources.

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
