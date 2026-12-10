---
title: Power BI, data visualization and Excel data analysis
summary: Excel formulas (IF, XLOOKUP, SUMIFS, COUNTIFS), PivotTables and cleaning, Power BI's workflow (Power Query, data model, DAX, visuals), and choosing the right chart.
agent_category: Technical Aptitude
agent_topic:
- Power BI & Data Visualization
- Excel Data Analysis
takeaways:
- SUMIFS and COUNTIFS total or count rows that meet several conditions
- In Power BI: Power Query cleans, the model relates tables, DAX calculates, visuals show
- Measures are calculated at query time for the current filters; calculated columns are stored per row
---
## Excel essentials

| Formula | Purpose | Example |
| --- | --- | --- |
| IF | condition | =IF(B2>=50,"Pass","Fail") |
| SUMIFS | conditional sum | =SUMIFS(D:D, B:B, "South", C:C, "2026") |
| COUNTIFS | conditional count | =COUNTIFS(B:B, "South", D:D, ">1000") |
| AVERAGEIFS | conditional average | =AVERAGEIFS(D:D, B:B, "North") |
| XLOOKUP | find a value | =XLOOKUP(A2, Products[ID], Products[Price]) |
| VLOOKUP | older lookup (looks right only) | =VLOOKUP(A2, F:H, 3, FALSE) |
| INDEX + MATCH | flexible lookup | =INDEX(H:H, MATCH(A2, F:F, 0)) |
| TEXT, LEFT, TRIM | text cleaning | =TRIM(A2) |

:::example Absolute references
Why write $B$1 in =A2*$B$1? **Answer.** The dollar signs fix the cell, so copying the formula down still uses B1 (for example a tax rate).
:::

**PivotTables** summarise data by dragging fields into Rows, Columns, Values and Filters. Other tools: conditional formatting, data validation, remove duplicates, Text to Columns, what-if analysis (Goal Seek).

## Power BI workflow

| Step | Tool | Example |
| --- | --- | --- |
| Get and clean data | Power Query | remove nulls, split columns, merge tables |
| Model | relationships (star schema) | Sales fact table linked to Date, Product, Region dimensions |
| Calculate | DAX | Total Sales = SUM(Sales[Amount]) |
| Visualise | report canvas | cards, bar charts, slicers |
| Share | Power BI Service | dashboards, scheduled refresh, row-level security |

```text
Total Sales  = SUM(Sales[Amount])
Sales LY     = CALCULATE([Total Sales], SAMEPERIODLASTYEAR('Date'[Date]))
Growth %     = DIVIDE([Total Sales] - [Sales LY], [Sales LY])
```

| Measure | Calculated column |
| --- | --- |
| computed for the current filter context | computed once per row, stored |
| used for totals and ratios | used for slicing and grouping |

## Choosing a chart

| Goal | Chart |
| --- | --- |
| Compare categories | bar / column |
| Trend over time | line |
| Part of a whole (few parts) | pie or donut, or a stacked bar |
| Relationship of two numbers | scatter |
| Distribution | histogram, box plot |
| One key number | card / KPI |
| Geography | map |

## Practice

**Q1.** Formula to count orders over ₹1,000 from the South region? **Answer: =COUNTIFS(Region, "South", Amount, ">1000").**

**Q2.** Which Power BI tool removes blank rows before modelling? **Answer: Power Query.**

**Q3.** Best chart for monthly revenue over two years? **Answer: Line chart.**

:::practice aptitude
Practise technical questions in the Aptitude Trainer.
:::
