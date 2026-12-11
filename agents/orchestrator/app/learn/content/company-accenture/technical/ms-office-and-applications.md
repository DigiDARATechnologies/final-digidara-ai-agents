---
title: Accenture MS Office and common applications
summary: The "common applications and MS Office" section of the Accenture technical test: Word, Excel, PowerPoint, Outlook and Windows shortcuts, Excel formulas with worked results, and file and computer basics.
takeaways:
- About 10 – 12 short, fact-based questions; easy marks with a little revision
- Excel formulas (SUM, AVERAGE, COUNT, IF, VLOOKUP) and keyboard shortcuts are the most common
- Learn the tables in this lesson; most questions test one fact
---
## What to expect

The Accenture technical assessment is reported to include **about 10 – 12 questions on MS Office and common applications**. Most candidates skip this preparation, so a few hours here give you an advantage. The questions below are written in the Accenture style for practice.

## Common shortcuts (all Office apps)

| Shortcut | Action |
| --- | --- |
| Ctrl + C / X / V | Copy / cut / paste |
| Ctrl + Z / Ctrl + Y | Undo / redo |
| Ctrl + S | Save |
| Ctrl + P | Print |
| Ctrl + F / Ctrl + H | Find / find and replace |
| Ctrl + B / I / U | Bold / italic / underline |
| Ctrl + K | Insert a hyperlink |
| Ctrl + A | Select all |

## Word

| Shortcut or feature | Action |
| --- | --- |
| Ctrl + E / L / R / J | Centre / left / right / justify |
| Ctrl + Enter | Page break |
| F7 | Spelling and grammar check |
| Track Changes (Review tab) | Records every edit for others to accept or reject |
| Mail Merge | Creates many personalised letters from one template and a data list |
| Header and footer | Text repeated at the top and bottom of every page |

**Q1.** Which Word feature creates personalised letters for 200 customers from one template?

**Answer: Mail Merge.**

**Q2.** Which feature lets a reviewer's edits be accepted or rejected later?

**Answer: Track Changes.**

## Excel

| Item | Meaning |
| --- | --- |
| Cell address | Column letter + row number, such as B3 |
| Range | A block of cells, such as A1:A10 |
| `$A$1` | Absolute reference; it does not change when copied |
| `A$1` / `$A1` | Mixed reference: row fixed / column fixed |
| F4 | Cycles a reference through absolute and relative forms |
| F2 | Edit the active cell |
| Alt + = | AutoSum |
| Ctrl + ; | Insert today's date |
| Ctrl + Home | Go to cell A1 |
| Rows × columns (modern Excel) | 1,048,576 rows × 16,384 columns (last column XFD) |

### Formulas with worked results

Assume A1 = 10, A2 = 20, A3 = 30, A4 = "N/A" (text), and B1 = 45.

| Formula | Result | Why |
| --- | --- | --- |
| `=SUM(A1:A3)` | 60 | Adds the numbers |
| `=AVERAGE(A1:A3)` | 20 | 60 / 3 |
| `=COUNT(A1:A4)` | 3 | Counts only numbers |
| `=COUNTA(A1:A4)` | 4 | Counts non-empty cells, including text |
| `=MAX(A1:A3)` | 30 | Largest value |
| `=IF(B1>=50, "Pass", "Fail")` | Fail | 45 is not at least 50 |
| `=ROUND(3.456, 1)` | 3.5 | One decimal place |
| `=MOD(17, 5)` | 2 | Remainder |
| `=LEN("Accenture")` | 9 | Number of characters |
| `=UPPER("cloud")` | CLOUD | Upper case |
| `=CONCAT("Acc", "enture")` | Accenture | Joins text (older: CONCATENATE or &) |
| `=COUNTIF(A1:A3, ">15")` | 2 | 20 and 30 |

**Q3.** Which function looks up a value in the first column of a table and returns a value from another column?

**Answer: VLOOKUP**, for example `=VLOOKUP(101, A2:C50, 3, FALSE)`. FALSE asks for an exact match. Newer Excel also has XLOOKUP.

**Q4.** The formula `=A1*$B$1` is in C1. What does it become when copied to C2?

**Answer: `=A2*$B$1`.** The relative part changes; the absolute `$B$1` stays fixed.

**Q5.** Which chart is best for showing parts of a whole? (a) line (b) pie (c) scatter

**Answer: (b) pie.** Line charts show trends over time; scatter charts show relationships between two values.

**Q6.** Which feature shows only the rows that meet a condition, without deleting the others? (a) sort (b) filter (c) merge

**Answer: (b) filter.**

## PowerPoint

| Shortcut or feature | Action |
| --- | --- |
| F5 | Start the slideshow from the first slide |
| Shift + F5 | Start from the current slide |
| Ctrl + M | New slide |
| Slide Master | Controls the design of all slides at once |
| Transition / Animation | Effect between slides / effect on an object within a slide |

**Q7.** Where do you change the font and logo on every slide at once?

**Answer: Slide Master.**

## Outlook and Windows

| Shortcut | Action |
| --- | --- |
| Ctrl + R / Ctrl + Shift + R | Reply / reply all (Outlook) |
| Ctrl + F | Forward an email (Outlook) |
| Alt + Tab | Switch between open windows |
| Windows + D | Show the desktop |
| Windows + L | Lock the computer |
| Windows + E | Open File Explorer |
| Ctrl + Shift + Esc | Open Task Manager |

**Q8.** Which email field sends a copy to someone without the other recipients seeing it? (a) To (b) CC (c) BCC

**Answer: (c) BCC** (blind carbon copy).

## Files and computer basics

| Extension | File type |
| --- | --- |
| .docx / .xlsx / .pptx | Word / Excel / PowerPoint |
| .pdf | Portable Document Format |
| .csv | Comma-separated values (plain-text table) |
| .zip | Compressed archive |
| .exe | Windows program |

**Q9.** Which is volatile memory? (a) ROM (b) RAM (c) SSD

**Answer: (b) RAM.** Its contents are lost when power goes off.

**Q10.** 1 KB is how many bytes?

**Answer: 1,024 bytes** (in the binary convention used in most tests).

:::tip
Open Excel and type the formulas in the table above yourself. Five minutes of practice makes these answers stick far better than reading.
:::

:::practice aptitude sets=ms-office
Practise more application and computer basics questions in the Aptitude Trainer.
:::
