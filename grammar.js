module.exports = grammar({
  name: "asm",
  extras: ($) => [/ |\t|\r/, $.line_comment, $.block_comment],
  conflicts: ($) => [
    [$._expr, $.address],
    [$._expr, $._tc_expr],
    [$._expr, $.reg],
  ],

  rules: {
    program: ($) => seq(repeat("\n"), repeatSep(repeat1("\n"), $._item)),
    _item: ($) => choice($.meta, $.label, $.const, $.instruction, $.macro, $.end_macro, $.bit_declaration),
    macro: ($) =>
      seq(
        field("macro_start", $.macro_mark),
        choice(seq(field("variable", $.word), choice(repeatSep(",", $._expr), repeat($._tc_expr))), $.string),
      ),
    end_macro: ($) => field("macro_end", $.macro_mark),
    meta: ($) =>
      seq(
        field("kind", $.meta_ident),
        optional(
          choice(
            seq($._expr, repeat(seq(",", optional($._expr)))),
            // `.macro name param=default, param`
            seq($.ident, $._macro_argument, repeat(seq(",", $._macro_argument))),
          ),
        ),
      ),
    _macro_argument: ($) => seq($.ident, optional(seq("=", choice($.int, $.float, $.string, $.ident)))),
    label: ($) =>
      choice(
        seq(
          choice($.meta_ident, choice(alias($.word, $.ident), alias($.op, $.ident), alias($._ident, $.ident))),
          ":",
          optional(choice(seq("(", $.ident, ")"), $.meta, $.instruction)),
        ),
        seq("label", field("name", alias(choice($.op, $.word), $.word))),
      ),
    const: ($) => seq("const", field("name", $.word), field("value", $._tc_expr)),
    instruction: ($) =>
      prec.left(1, seq(field("kind", alias($.op, $.word)), choice(repeatSep(",", $._expr), repeat($._tc_expr)))),
    _expr: ($) =>
      choice(
        $.ptr,
        $.ident,
        $.int,
        $.string,
        $.float,
        $.list,
        $.tc_infix,
        seq(optional(choice("$", "*")), "(", $._tc_expr, ")"),
        prec.dynamic(1, seq(choiceBetweenCase("offset"), $.word)),
      ),

    // ARMv7
    list: ($) => seq("{", optional(seq($.reg, repeat(seq(choice(",", "-"), $.reg)), optional(","))), "}"),

    ptr: ($) =>
      choice(
        // AT&T indirect jump target (`*%rax`) and segment override (`%fs:0x28`)
        seq("*", choice($.reg, $.ptr)),
        seq($.reg, ":", choice($.int, $.ptr, $.ident)),
        // Intel
        seq(
          optional(seq(choiceBetweenCase("byte", "word", "dword", "qword"), optional(choiceBetweenCase("ptr")))),
          "[",
          $.reg,
          repeat(seq(choice("+", "-", "*"), choice($.int, $.ident))),
          "]",
        ),
        // AT&T
        // DISP(BASE, INDEX, SCALE)
        prec(
          2,
          seq(
            field("disp", optional(choice($.int, $.ident, $.tc_infix))),
            "(",
            choice(
              $.reg,
              sep(
                ",",
                field("base", optional($.reg)),
                field("index", $.reg),
                field("scale", optional(choice("1", "2", "4", "8"))),
              ),
            ),
            ")",
          ),
        ),
        seq("*", "rel", "[", $.int, "]"),
        // Aarch64 and ARMv7
        seq(
          "[",
          $.reg,
          optional(seq(",", choice($.int, seq($.reg, optional(seq(",", $.instruction, $.int)))))),
          "]",
          optional("!"),
        ),
        prec.right(
          1,
          seq("[", $.reg, "]", optional(seq(",", choice($.int, seq($.reg, optional(seq(",", $.instruction, $.int))))))),
        ),
      ),
    // Turing Complete
    _tc_expr: ($) => choice($.ident, $.int, $.string, $.tc_infix, seq("(", $._tc_expr, ")")),
    tc_infix: ($) =>
      choice(
        ...[
          ["+", 0],
          ["-", 0],
          ["*", 1],
          ["/", 1],
          ["%", 1],
          ["|", 2],
          ["^", 3],
          ["&", 4],
          ["<<", 5],
          [">>", 5],
        ].map(([op, p]) => prec.left(p, seq(field("lhs", $._tc_expr), field("op", op), field("rhs", $._tc_expr)))),
      ),
    bit_declaration: ($) => seq("[", "bits", $.int, "]"),
    // The `#` form outranks a `#` comment of the same start; without the higher precedence a comment after an
    // operand-less instruction was read as the start of an immediate.
    int: (_) => {
      const digits = /[0-9][0-9_]*|0x[0-9A-Fa-f][0-9A-Fa-f_]*|0b[01][01_]*/;
      return choice(
        token(prec(1, seq("#", optional("-"), digits))),
        token(seq(optional("$"), optional(choice("-", "~")), digits)),
        token(seq(optional("-"), "$", /[0-9A-Fa-f][0-9A-Fa-f_]*/)),
      );
    },
    float: (_) => token(prec(2, /#?-?[0-9][0-9_]*\.([0-9][0-9_]*)?/)),
    string: ($) =>
      choice(
        /"[^"]*"/,
        /'[^']*'/,
        /\$'\\?[^\n]'?/, // GAS character immediate, `$'a`
      ),

    op: ($) => /[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)*/,
    word: ($) => /[a-zA-Z0-9_]+/,
    macro_mark: ($) => /%[a-zA-Z0-9_]+/,
    _reg: ($) => /%?[a-z0-9]+/,
    address: ($) => choice(/[=\$][a-zA-Z0-9_]+/, "$"), // GAS x86 address, NASM here `$`
    _macro_parameter: (_) => /\\[a-zA-Z0-9_@]+/, // GAS `\name` inside `.macro`
    _type_operand: (_) => /@[a-z_]+/, // ELF `@function`, `@progbits`
    flag: ($) => /[a-zA-Z0-9_]+\.t/, // RISC-V vector mask flag
    reg: ($) =>
      choice($._reg, $.word, $.address, $.flag, $._macro_parameter, alias(choiceBetweenCase("offset"), $.word)),
    meta_ident: ($) => /\.[a-z_][a-z0-9_]*/,
    // with an ELF relocation suffix (`printf@PLT`) or an AArch64 relocation prefix (`:lo12:tab`)
    _ident: ($) => /(:[a-z0-9_]+:)?[a-zA-Z_0-9.]+(@[A-Za-z]+)?/,
    ident: ($) => choice($._ident, $.meta_ident, $.reg, $._type_operand),

    line_comment: ($) => choice(token(seq("#", /.*/)), /(\/\/|;).*/),
    block_comment: ($) => token(seq("/*", /[^*]*\*+([^/*][^*]*\*+)*/, "/")),
  },
});

function repeatSep(separator, rule) {
  return optional(seq(rule, repeat(seq(separator, rule)), optional(separator)));
}

function sep(separator, ...rules) {
  if (rules.length === 0) return optional();
  let parts = [rules[0]];
  for (let i = 1; i < rules.length; i++) {
    parts.push(separator, rules[i]);
  }
  return seq(...parts);
}

function choiceBetweenCase(...values) {
  return choice(...values.flatMap((v) => [String(v).toLowerCase(), String(v).toUpperCase()]));
}
