---
title: Web basics for GenC Next and Pro (HTML, CSS, JavaScript)
summary: The HTML, CSS and JavaScript questions reported in the higher Cognizant tracks, with short notes, practice MCQs and JavaScript output questions checked by running them.
takeaways:
- GenC Next and Pro tests are reported to include web technology questions alongside SQL and coding
- Most questions test one fact: a tag, a CSS property or how JavaScript treats a value
- JavaScript output questions test type conversion, references and scope; run small snippets to learn them
---
## Why web basics matter for Cognizant

Candidates for **GenC Next** and **GenC Pro** report a technical section with **SQL, web technologies (HTML, CSS, JavaScript) and coding**. GenC candidates see fewer of these questions, but they still come up in technical interviews. The questions below are written in the Cognizant style for practice; every JavaScript output was checked by running the code.

## HTML essentials

| Topic | What to remember |
| --- | --- |
| Structure | `<!DOCTYPE html>`, `<html>`, `<head>` (title, meta, links), `<body>` (visible content) |
| Headings and text | `<h1>` to `<h6>`, `<p>`, `<br>` (line break), `<strong>`, `<em>` |
| Links and images | `<a href="...">`, `<img src="..." alt="...">`; `alt` is shown if the image fails and is read by screen readers |
| Lists | `<ul>` (bullets), `<ol>` (numbers), `<li>` (item) |
| Tables | `<table>`, `<tr>` (row), `<th>` (header cell), `<td>` (data cell); `colspan` and `rowspan` merge cells |
| Forms | `<form action="..." method="post">`, `<input type="text / email / password / checkbox / radio">`, `<select>`, `<textarea>`, `<button>` |
| Semantic tags | `<header>`, `<nav>`, `<main>`, `<section>`, `<article>`, `<footer>`: they describe meaning and help accessibility and SEO |
| Block vs inline | `<div>`, `<p>`, `<h1>` start on a new line (block); `<span>`, `<a>`, `<img>` stay in the line (inline) |

**Q1.** Which tag creates a numbered list?

**Answer: `<ol>`** (ordered list). `<ul>` makes a bulleted list.

**Q2.** Which attribute of `<img>` gives text shown when the image cannot load?

**Answer: `alt`.**

**Q3.** Which `<input>` type hides the characters as the user types?

**Answer: `type="password"`.**

**Q4.** Which tag is used for a table header cell?

**Answer: `<th>`.** Its text is bold and centred by default.

**Q5.** Which HTTP method should a login form use, and why?

**Answer: POST.** GET puts the form data in the URL, where it can be seen and saved in browser history.

**Q6.** Which of these is an inline element: `<div>`, `<p>`, `<span>`, `<section>`?

**Answer: `<span>`.** The others are block elements.

## CSS essentials

| Topic | What to remember |
| --- | --- |
| Three ways to add CSS | Inline (`style="..."`), internal (`<style>` in the head), external (`<link rel="stylesheet">`) |
| Selectors | `p` (element), `.card` (class), `#main` (id), `div p` (descendant), `a:hover` (state) |
| Specificity | inline > id > class > element; with equal specificity, the later rule wins; `!important` overrides normal rules |
| Box model | content → padding → border → margin (from inside out) |
| `box-sizing: border-box` | width includes padding and border |
| `display` | `block`, `inline`, `inline-block`, `none` (removed from layout), `flex`, `grid` |
| `position` | `static` (default), `relative`, `absolute` (relative to the nearest positioned parent), `fixed` (relative to the screen), `sticky` |
| Hiding | `display: none` removes the space; `visibility: hidden` keeps the space |
| Responsive design | media queries: `@media (max-width: 600px) { ... }` |

**Q7.** In the box model, which layer is between the content and the border?

**Answer: Padding.** Margin is outside the border.

**Q8.** A paragraph has `class="note"` and `id="first"`. One rule sets `.note { color: blue; }` and another `#first { color: red; }`. What colour is the text?

**Answer: Red.** An id selector is more specific than a class selector, so the order of the rules does not matter here.

**Q9.** Which selector targets an element with `id="header"`?

**Answer: `#header`.** A dot (`.header`) targets a class.

**Q10.** What is the difference between `display: none` and `visibility: hidden`?

**Answer:** `display: none` removes the element and its space from the layout; `visibility: hidden` hides it but keeps the empty space.

**Q11.** Which `position` value keeps an element in the same place on the screen while the page scrolls?

**Answer: `fixed`.**

**Q12.** A box has `width: 200px`, `padding: 10px` and `border: 5px`, with the default `box-sizing: content-box`. What is its total width on the page (ignoring margin)?

**Answer: 230px.** 200 + 10 × 2 + 5 × 2 = 230. With `border-box` it would be 200px.

## JavaScript essentials

| Topic | What to remember |
| --- | --- |
| Declaring variables | `var` (function scope, hoisted), `let` (block scope), `const` (block scope, cannot be reassigned) |
| Data types | string, number, boolean, undefined, null, object, symbol, bigint |
| `==` vs `===` | `==` converts types before comparing; `===` compares value **and** type; prefer `===` |
| Falsy values | `false`, `0`, `""`, `null`, `undefined`, `NaN`; everything else is truthy (even `"0"` and `[]`) |
| Arrays | `push`, `pop`, `map`, `filter`, `reduce`, `forEach`, `includes`, `sort` |
| DOM | `document.getElementById("x")`, `document.querySelector(".card")`, `element.addEventListener("click", fn)` |
| Async | `setTimeout`, promises, `async` / `await`, `fetch()` for HTTP requests |

## JavaScript output questions

These are the questions that catch most candidates. Every output below was produced by running the code in Node.js.

**Q13.** What does this print?

```javascript
console.log(typeof null);
```

**Answer: `object`.** This is a well-known bug from the first version of JavaScript, kept for compatibility. `null` is still its own type.

**Q14.** What does this print?

```javascript
console.log(0.1 + 0.2 === 0.3);
```

**Answer: `false`.** Decimal fractions cannot be stored exactly in binary, so 0.1 + 0.2 is 0.30000000000000004.

**Q15.** What does this print?

```javascript
console.log("5" + 3, "5" - 3);
```

**Answer: `53 2`.** With `+`, if one side is a string, JavaScript joins strings. `-` only works on numbers, so `"5"` is converted to 5.

**Q16.** What does this print?

```javascript
console.log([1, 2, 3].map(x => x * 2));
```

**Answer: `[2, 4, 6]`.** `map` returns a new array with the function applied to each element.

**Q17.** What does this print?

```javascript
let a = [1, 2, 3];
let b = a;
b.push(4);
console.log(a.length);
```

**Answer: `4`.** Arrays are objects, so `b = a` copies the reference, not the array. Both names point to the same array.

**Q18.** What does this print?

```javascript
console.log(1 == "1", 1 === "1");
```

**Answer: `true false`.** `==` converts `"1"` to a number; `===` also checks the type.

**Q19.** What does this function return?

```javascript
function f() {
  const r = x;
  var x = 5;
  return r;
}
console.log(f());
```

**Answer: `undefined`.** `var x` is **hoisted**: the declaration moves to the top of the function, but the value 5 is assigned only on its own line. With `let x` instead, the code would throw a ReferenceError.

**Q20.** What does this print?

```javascript
console.log([..."abc"].reverse().join(""));
```

**Answer: `cba`.** The spread operator splits the string into characters, `reverse` flips the array and `join("")` makes a string again.

**Q21.** What does this print?

```javascript
console.log(typeof NaN);
```

**Answer: `number`.** NaN ("not a number") is a special value of the number type.

**Q22.** Does this code run, and what does it print?

```javascript
const obj = { name: "GenC" };
obj.name = "Next";
console.log(obj.name);
```

**Answer: Yes, it prints `Next`.** `const` stops you from reassigning `obj` to a new object, but the object's properties can still change.

**Q23.** What does this print?

```javascript
console.log([3, 1, 10].sort());
```

**Answer: `[1, 10, 3]`.** Without a compare function, `sort` compares values **as strings**, and "10" comes before "3". To sort numbers, use `sort((a, b) => a - b)`.

**Q24.** What do these two loops print?

```javascript
for (var i = 0; i < 3; i++) setTimeout(() => console.log(i));
for (let j = 0; j < 3; j++) setTimeout(() => console.log(j));
```

**Answer: `3 3 3`, then `0 1 2`.** The timers run after the loops finish. With `var`, all three callbacks share one `i`, which is 3 by then. With `let`, each loop step gets its own `j`.

**Q25.** What does this print?

```javascript
console.log(Boolean(""), Boolean("0"));
```

**Answer: `false true`.** The empty string is falsy, but `"0"` is a non-empty string, so it is truthy.

**Q26.** What does this print?

```javascript
console.log([1, 2, 3].filter(x => x > 1).reduce((s, x) => s + x, 0));
```

**Answer: `5`.** `filter` keeps `[2, 3]`, and `reduce` adds them starting from 0.

:::trick
For output questions, ask three things: Is there a **string** involved (joining instead of adding)? Is it a **reference** (two names for one object)? Is it **hoisting or scope** (`var` versus `let`)? Most tricky questions are one of these.
:::

:::interview
Interviewers for GenC Next often ask: "What is the difference between `let`, `const` and `var`?", "What is the DOM?" and "What is the difference between `==` and `===`?" Answer in one or two sentences with a small example.
:::

:::practice mock-interview
Practise web technology questions in the Mock Interview Agent.
:::
