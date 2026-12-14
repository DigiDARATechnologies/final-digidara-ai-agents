---
title: React and Flask fundamentals
summary: React components, JSX, props, state and hooks (useState, useEffect), lists and keys; Flask routes, request handling, templates, JSON APIs and how a React front end talks to a Flask back end.
agent_category: Technical Aptitude
agent_topic:
- React Fundamentals
- Flask Web Development
takeaways:
- React re-renders a component when its state or props change
- useEffect runs side effects (fetching data) after render; its dependency array controls when
- A Flask route maps a URL and method to a Python function
---
## React

| Concept | Meaning |
| --- | --- |
| Component | a function that returns UI (JSX) |
| JSX | HTML-like syntax inside JavaScript |
| Props | inputs passed from parent to child (read-only) |
| State | data a component owns and can change |
| Hooks | functions like useState and useEffect |
| Virtual DOM | React compares old and new trees and updates only what changed |

```jsx
import { useEffect, useState } from "react";

function Courses() {
  const [courses, setCourses] = useState([]);

  useEffect(() => {
    fetch("/api/courses")
      .then((res) => res.json())
      .then(setCourses);
  }, []);                 // empty array: run once after the first render

  return (
    <ul>
      {courses.map((c) => (
        <li key={c.id}>{c.title}</li>
      ))}
    </ul>
  );
}
```

:::remember
Give list items a stable, unique **key** (an id, not the array index) so React can track them. Never change state directly (`courses.push(x)`); call the setter with a new value.
:::

| useEffect dependency array | Runs |
| --- | --- |
| none | after every render |
| [] | once, after the first render |
| [id] | after the first render and whenever id changes |

## Flask

```python
from flask import Flask, jsonify, request

app = Flask(__name__)
courses = [{"id": 1, "title": "Python"}]

@app.route("/api/courses", methods=["GET"])
def list_courses():
    return jsonify(courses)

@app.route("/api/courses", methods=["POST"])
def add_course():
    data = request.get_json()
    course = {"id": len(courses) + 1, "title": data["title"]}
    courses.append(course)
    return jsonify(course), 201

if __name__ == "__main__":
    app.run(debug=True)
```

| Flask feature | Use |
| --- | --- |
| @app.route | map URL + method to a function |
| request.args / request.get_json() | query parameters / JSON body |
| render_template | HTML pages with Jinja2 templates |
| Blueprints | split a large app into modules |
| Flask-SQLAlchemy | database models |
| flask-cors | allow requests from a React dev server on another port |

## How they connect

React (browser) → `fetch("/api/courses")` → Flask returns JSON → React stores it in state → the list re-renders.

## Practice

**Q1.** Which hook stores a counter value? **Answer: useState.**

**Q2.** Status code returned by add_course above? **Answer: 201.**

**Q3.** How do you read `?page=2` in Flask? **Answer: request.args.get("page").**

:::practice leetcode
Practise coding with the coding agent.
:::
