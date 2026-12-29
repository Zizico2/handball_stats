const numbers = new Map<string, number>();
function addNumbers(words: string[], tens: string[], join: string) {
  words.forEach((word, n) => {
    numbers.set(word, n);
  });
  tens.forEach((word, i) => {
    const n = (i + 2) * 10;
    numbers.set(word, n);
    for (let j = 1; j <= 9; j++) numbers.set(word + join + words[j], n + j);
  });
}
addNumbers(
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
    " ",
  ),
  "twenty thirty forty fifty sixty seventy eighty ninety".split(" "),
  " ",
);
addNumbers(
  "zero um dois tres quatro cinco seis sete oito nove dez onze doze treze catorze quinze dezasseis dezassete dezoito dezanove".split(
    " ",
  ),
  "vinte trinta quarenta cinquenta sessenta setenta oitenta noventa".split(" "),
  " e ",
);
numbers.set("quatorze", 14);
numbers.set("dezesseis", 16);
numbers.set("dezessete", 17);
numbers.set("dezenove", 19);

const numberPattern = new RegExp(
  String.raw`\b(?:${[...numbers.keys()].sort((a, b) => b.length - a.length).join("|")})\b`,
  "g",
);

export function normalize(input: string): string {
  return (
    input
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim()
      .replace(/^o (?=.+ marcou\b)/, "")
      // Keep explicit "número um" and compound numbers like "vinte e um".
      .replace(/\b(numero|jogador) um\b/g, "$1 1")
      .replace(/\b(foi|marcou|fez) um (?=golo?\b)/g, "")
      .replace(/\bfoi um (?=remate\b)/g, "")
      .replace(/(?<!\be )\bum (?=golo?\b|remate\b)/g, "")
      .replace(/\bno (?=canto |poste\b)/g, "")
      .replace(numberPattern, (word) => String(numbers.get(word)))
      .replace(/\b(\d+) *(?:meters?|metres?|metros?|m)\b/g, "$1m")
      .replace(/\b(\d+) *(?:minutes?|minutos?|mins?)\b/g, "$1min")
  );
}
