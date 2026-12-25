const SHIFTS = ["lsl", "lsr", "asr", "ror"];
const EXTENDS = ["uxtw", "sxtw", "sxtx"];

module.exports = grammar({
  name: "asm",
  extras: ($) => [/ |\t|\r/, $.line_comment, $.block_comment],
  conflicts: ($) => [
    [$._expr, $.address],
    [$._expr, $._tc_expr],
    [$._expr, $.reg],
    [$.data_definition, $.reg],
  ],

  rules: {
    program: ($) => seq(repeat("\n"), repeatSep(repeat1("\n"), $._item)),
    _item: ($) =>
      choice(
        $.meta,
        $.label,
        $.const,
        $.instruction,
        $.macro,
        $.end_macro,
        $.bit_declaration,
        $.data_definition,
        $.macro_call,
        $.times,
      ),
    // NASM `times 8 db 1, 2`
    times: ($) => seq("times", field("count", $._tc_expr), $.instruction),
    // NASM and MASM name data without a colon, `msg db "a", 0`. The first value is no address, so that
    // `_DATA SEGMENT DWORD` does not read `DWORD` as the size of one
    data_definition: ($) =>
      prec.dynamic(
        -1,
        seq(
          field("name", alias($.op, $.word)),
          field("kind", $.word),
          choice($._tc_expr, $.float, $.unary_expr),
          repeat1(seq(",", $._expr)),
        ),
      ),
    // A C preprocessor macro used as a statement, `SEG(A|B, 0)`, told by its capital letters
    macro_call: ($) =>
      prec.right(seq($._macro_call_start, optional(seq($._expr, repeat(seq(",", $._expr)))), ")", optional(":"))),
    _macro_call_start: (_) => /[A-Z_][A-Z0-9_]*\(/,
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
            seq($._expr, repeat(seq(",", optional(choice($._expr, $._keyword_argument))))),
            // `.macro name param=default, param`
            seq($.ident, $._macro_argument, repeat(seq(",", $._macro_argument))),
          ),
        ),
      ),
    _macro_argument: ($) =>
      seq($.ident, optional(choice(seq("=", choice($.int, $.float, $.string, $.ident)), seq(":", $.ident)))),
    label: ($) =>
      choice(
        seq(
          choice(
            $.meta_ident,
            alias($.word, $.ident),
            alias($.op, $.ident),
            alias($._ident, $.ident),
            alias($._macro_parameter, $.ident),
            alias("times", $.ident),
          ),
          ":",
          optional(choice(seq("(", $.ident, ")"), $.meta, $.instruction, $.times)),
        ),
        seq("label", field("name", alias(choice($.op, $.word), $.word))),
      ),
    // Turing Complete `const NAME value`; GAS projects also define a `const name, align=4` macro
    const: ($) =>
      seq(
        "const",
        field("name", $.word),
        optional(choice(field("value", $._tc_expr), repeat1(seq(",", $._keyword_argument)))),
      ),
    // `export=1`, as passed to a macro
    _keyword_argument: ($) => seq($.ident, "=", $._tc_expr),
    instruction: ($) =>
      prec.left(
        1,
        seq(
          // a macro argument may name the instruction, `\op\()4 d0, d1`
          field("kind", choice(alias($.op, $.word), alias($._macro_parameter, $.word))),
          // a macro invocation may leave its first argument empty, `innerloop , preload`
          choice(seq(optional(","), repeatSep(",", choice($._expr, $._keyword_argument))), repeat($._tc_expr)),
        ),
      ),
    _expr: ($) =>
      choice(
        $.ptr,
        $.ident,
        $.int,
        $.string,
        $.float,
        $.list,
        // vector lane, `v6.s[0]`
        seq(choice($.ident, $.list), $._lane),
        // ARM base register writeback, `ldm r0!, {r4}`
        seq($.ident, token.immediate("!")),
        $.tc_infix,
        $._parenthesized,
        seq(choice("$", "*", "="), $._parenthesized),
        $.unary_expr,
        $.relocation,
        $.shift,
        prec.dynamic(1, seq(choiceBetweenCase("offset"), $.word)),
      ),

    // `-flags`, `~MASK`, `!\flag`
    unary_expr: ($) => prec(6, seq(field("op", choice("-", "~", "!")), $._tc_expr)),
    // `%hi(sym)`, `%lo(%neg(%gp_rel(f)))`, and the `%(\index)` of a macro body
    relocation: ($) => seq($._relocation_start, $._tc_expr, ")"),
    _relocation_start: (_) => /%((hi|lo|higher|highest|neg|call16|gp_rel|(got|tprel|dtprel|pcrel)[a-z0-9_]*)?)\(/,
    // ARM shifted operand, `r3, lsr r12`; an extend needs no amount, `w9, uxtw`
    shift: ($) => {
      const kind = (names) => field("kind", alias(choiceBetweenCase(...names), $.word));
      const amount = choice(
        alias($._shift_register, $.reg),
        $.int,
        $._symbolic_offset,
        alias($._shift_infix, $.tc_infix),
      );
      // without an amount a shift name is a symbol, `call ror`
      return prec.right(1, choice(seq(kind(SHIFTS), amount), seq(kind(EXTENDS), optional(amount))));
    },
    // `#8 - (n)`; written with blanks, which `_symbolic_offset` cannot take without swallowing comments
    _shift_infix: ($) =>
      seq(field("lhs", $.int), field("op", choice("+", "-", "*")), field("rhs", choice($.int, $._parenthesized))),
    _shift_register: ($) => choice($.word, $._macro_parameter),

    // ARMv7
    list: ($) => seq("{", optional(seq($._list_item, repeat(seq(choice(",", "-"), $._list_item)), optional(","))), "}"),
    // NEON and SVE registers carry their arrangement, `v0.16b`
    _list_item: ($) => seq(choice($.reg, alias($._vector_reg, $.reg), alias($._pasted_reg, $.reg)), optional($._lane)),
    _lane: ($) => seq(token.immediate("["), optional($._tc_expr), "]"),
    // a register number from a macro argument, `{q\i}`
    _pasted_reg: (_) => /[a-z]+\\[a-zA-Z0-9_]+/,
    _vector_reg: (_) => /([a-z]|\\[a-zA-Z0-9_]+)([a-z0-9_]|\\\(\)|\\[a-zA-Z0-9_]+)*\.[0-9]*[a-z]/,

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
            field("disp", optional(choice($.int, $.ident, $.tc_infix, $.relocation, $._parenthesized))),
            "(",
            choice(
              $.reg,
              seq(
                field("base", optional($.reg)),
                ",",
                field("index", $.reg),
                optional(seq(",", field("scale", optional(choice("1", "2", "4", "8"))))),
              ),
            ),
            ")",
          ),
        ),
        seq("*", "rel", "[", $.int, "]"),
        // a C preprocessor macro naming a symbol, `X(ff_\type\()_neon)`
        seq(field("disp", $.ident), "(", alias($._pasted_ident, $.ident), ")"),
        // Motorola pre-decrement and post-increment in GNU as, `-(%sp)`, `(%sp)+`
        prec(3, seq("-", "(", $.reg, ")")),
        prec(3, seq("(", $.reg, ")", token.immediate("+"))),
        // Aarch64 and ARMv7
        seq("[", $.reg, optional(seq(",", $._offset)), "]", optional("!")),
        prec.right(1, seq("[", $.reg, "]", optional(seq(",", $._offset)))),
      ),
    _pasted_ident: (_) => /[A-Za-z_][A-Za-z0-9_]*(\\(\(\)|[A-Za-z0-9_]+)[A-Za-z0-9_]*)+/,
    _offset: ($) =>
      prec.right(
        1,
        choice($.int, seq(optional("-"), $.reg, optional(seq(",", $.instruction, $.int))), $._symbolic_offset),
      ),
    // `#NAME`, `#(16 * 2)`, `#12*4` and the NEON alignment `:128`
    _symbolic_offset: (_) =>
      token(prec(1, choice(/#[ \t]*[A-Za-z_(\\][^\]\n,]*/, /#-?[0-9]+[*+-][^\]\n,]*/, /#[ \t]+-?[0-9]+/, /:[0-9]+/))),
    // Turing Complete
    _tc_expr: ($) => choice($.ident, $.int, $.string, $.tc_infix, $.relocation, $._parenthesized),
    // a prefix operator is not read between space-separated operands, where `a -1` is two of them
    _parenthesized: ($) => seq("(", choice($._tc_expr, $.unary_expr), ")"),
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
          // assembler conditions, `.if \n >= 8`
          ["||", -3],
          ["&&", -2],
          ["==", -1],
          ["!=", -1],
          ["<", -1],
          [">", -1],
          ["<=", -1],
          [">=", -1],
        ].map(([op, p]) => {
          // A minus sign written against its left side is subtraction, not the sign of a number: `4f-1b`
          const operator = op === "-" ? choice(op, alias(token.immediate(prec(3, "-")), "-")) : op;
          const rhs = field("rhs", choice($._tc_expr, $.unary_expr));
          return prec.left(p, seq(field("lhs", $._tc_expr), field("op", operator), rhs));
        }),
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

    // may have a macro parameter pasted onto it, `smull\i`
    // also PowerPC record forms and branch hints (`andis.`, `beq-`) and SuperH `cmp/eq`
    op: ($) =>
      /[A-Za-z_]([A-Za-z0-9_]|\\\(\)|\\[A-Za-z0-9_]+)*(\.([A-Za-z0-9_]|\\\(\)|\\[A-Za-z0-9_]+)+)*(\/[a-z]+|\.|[+-])?/,
    word: ($) => /[a-zA-Z0-9_]+/,
    macro_mark: ($) => /%[a-zA-Z0-9_]+/,
    _reg: ($) => /%?[a-z0-9]+/,
    address: ($) => choice(/[=\$][a-zA-Z0-9_]+/, "$"), // GAS x86 address, NASM here `$`
    // GAS `\name` inside `.macro`, with what is pasted onto it: `\name\().4h`
    _macro_parameter: (_) => /\\([a-zA-Z0-9_@]+|\(\))([a-zA-Z0-9_.]|\\\(\)|\\[a-zA-Z0-9_]+)*/,
    _type_operand: (_) => /@[a-z_]+/, // ELF `@function`, `@progbits`
    flag: ($) => /[a-zA-Z0-9_]+\.t/, // RISC-V vector mask flag
    reg: ($) =>
      choice(
        $._reg,
        $.word,
        $.address,
        $.flag,
        $._macro_parameter,
        alias(choiceBetweenCase("offset", ...SHIFTS), $.word),
      ),
    meta_ident: ($) => /\.[a-z_][a-z0-9_]*/,
    // with an ELF relocation suffix (`printf@PLT`) or an AArch64 relocation prefix (`:lo12:tab`)
    _ident: ($) => /(:[a-z0-9_]+:)?[a-zA-Z_0-9.]([a-zA-Z_0-9.]|\\\(\)|\\[a-zA-Z0-9_@]+)*(@[A-Za-z]+)*/,
    ident: ($) => choice($._ident, $.meta_ident, $.reg, $._type_operand),

    // ARM starts a comment with `@`, told from `@function` by the blank after it
    // a `#` preprocessor line may continue over a backslash
    line_comment: ($) => choice(token(seq("#", /([^\\\n]|\\(.|\r?\n))*/)), /(\/\/|;).*/, /@([ \t@].*)?/),
    block_comment: ($) => token(seq("/*", /[^*]*\*+([^/*][^*]*\*+)*/, "/")),
  },
});

function repeatSep(separator, rule) {
  return optional(seq(rule, repeat(seq(separator, rule)), optional(separator)));
}

function choiceBetweenCase(...values) {
  return choice(...values.flatMap((v) => [String(v).toLowerCase(), String(v).toUpperCase()]));
}
