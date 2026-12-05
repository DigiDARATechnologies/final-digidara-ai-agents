/**
 * Real technology logos for Learning Hub course cards.
 *
 * The SVGs in src/assets/course-logos come from Devicon (https://devicon.dev, MIT licence).
 * The logos themselves are trademarks of their owners and are shown only to name the
 * technology a course teaches. A course without an entry here keeps its letter badge.
 */
import css3 from "../../assets/course-logos/css3.svg";
import django from "../../assets/course-logos/django.svg";
import flask from "../../assets/course-logos/flask.svg";
import git from "../../assets/course-logos/git.svg";
import github from "../../assets/course-logos/github.svg";
import html5 from "../../assets/course-logos/html5.svg";
import java from "../../assets/course-logos/java.svg";
import javascript from "../../assets/course-logos/javascript.svg";
import jupyter from "../../assets/course-logos/jupyter.svg";
import matplotlib from "../../assets/course-logos/matplotlib.svg";
import mongodb from "../../assets/course-logos/mongodb.svg";
import mysql from "../../assets/course-logos/mysql.svg";
import nodejs from "../../assets/course-logos/nodejs.svg";
import numpy from "../../assets/course-logos/numpy.svg";
import pandas from "../../assets/course-logos/pandas.svg";
import postgresql from "../../assets/course-logos/postgresql.svg";
import python from "../../assets/course-logos/python.svg";
import pytorch from "../../assets/course-logos/pytorch.svg";
import react from "../../assets/course-logos/react.svg";
import scikitlearn from "../../assets/course-logos/scikitlearn.svg";

/** Course slug -> logo URL. */
const LOGOS: Record<string, string> = {
  python, "interview-python": python, "interview-backend-python": python, "python-projects": python,
  java, "interview-java": java,
  javascript, "interview-javascript": javascript,
  "html-css": html5, "interview-web-development": css3,
  react,
  flask, "flask-web-project": flask,
  django,
  sql: mysql, "interview-sql": mysql,
  postgresql,
  mongodb,
  nodejs,
  numpy,
  pandas, "data-analysis-project": pandas,
  "machine-learning": scikitlearn, "ml-projects": scikitlearn, "ml-project": scikitlearn, "interview-ml-data-science": scikitlearn,
  "deep-learning": pytorch,
  "data-science": jupyter,
  "data-visualization": matplotlib,
  "interview-git-devops": git,
  "portfolio-and-github": github,
};

export const logoFor = (slug: string): string | undefined => LOGOS[slug];
