; General
(label
  [(ident) (word)] @label)

(reg) @variable.builtin

(meta
  kind: (_) @function.builtin)

(instruction
  kind: (_) @function.builtin)

(const
  name: (word) @constant)

; Comments
[
  (line_comment)
  (block_comment)
] @comment @spell

; Literals
(int) @number

(float) @number.float

(string) @string

(macro_mark) @keyword.directive

; Keywords
[
  "byte"
  "word"
  "dword"
  "qword"
  "ptr"
  "BYTE"
  "WORD"
  "DWORD"
  "QWORD"
  "PTR"
  "offset"
  "OFFSET"
  "bits"
  "rel"
  "label"
  "const"
] @keyword

; Operators & Punctuation
[
  "+"
  "-"
  "*"
  "/"
  "%"
  "|"
  "^"
  "&"
  "<<"
  ">>"
] @operator

[
  "("
  ")"
  "["
  "]"
] @punctuation.bracket

[
  ","
  ":"
] @punctuation.delimiter
