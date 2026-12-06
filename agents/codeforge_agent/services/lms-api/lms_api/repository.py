import json
import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from flask import current_app
from werkzeug.security import check_password_hash, generate_password_hash

from .db import connection
from .errors import ApiError


def technology_level(counts):
    """What one technology's own progress opens: the first difficulty with an
    unsolved practice problem (Easy, Medium or Hard), or "Professional" once
    every one is solved. A difficulty with a solved problem stays open, even if
    new easier problems were added since. counts: difficulty -> {"total", "solved"}."""
    difficulties = ("Easy", "Medium", "Hard")
    if not any(counts.get(d, {}).get("total") for d in difficulties):
        return "Easy"
    rows = [counts.get(d) or {"total": 0, "solved": 0} for d in difficulties]
    unsolved = next((i for i, count in enumerate(rows) if count["solved"] < count["total"]), None)
    if unsolved is None:
        return "Professional"
    worked = max((i for i, count in enumerate(rows) if count["solved"]), default=0)
    return difficulties[max(unsolved, worked)]


class MySqlRepository:
    def register_account(self, email, password, display_name):
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute("SELECT id FROM students WHERE email=%s", (email,))
            if cursor.fetchone():
                raise ApiError("An account already exists for this email.", 409, "email_exists")
            cursor.execute(
                "INSERT INTO students (external_user_id,email,password_hash,display_name) VALUES (%s,%s,%s,%s)",
                (f"local:{uuid.uuid4().hex}", email, generate_password_hash(password, method="scrypt"), display_name),
            )
            student_id = cursor.lastrowid
            conn.commit()
        return self._start_session(student_id)

    def login_account(self, email, password):
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute("SELECT * FROM students WHERE email=%s", (email,))
            row = cursor.fetchone()
        valid = bool(row and row.get("password_hash") and check_password_hash(row["password_hash"], password))
        if not valid:
            raise ApiError("Email or password is incorrect.", 401, "invalid_credentials")
        if not row["is_active"]:
            raise ApiError("This student account is inactive.", 403, "inactive_student")
        return self._start_session(row["id"])

    def _start_session(self, student_id):
        token = secrets.token_urlsafe(48)
        token_hash = hashlib.sha256(token.encode()).hexdigest()
        expires = datetime.now(timezone.utc) + timedelta(days=current_app.config["SESSION_DAYS"])
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute("DELETE FROM student_sessions WHERE expires_at < UTC_TIMESTAMP() OR revoked_at IS NOT NULL")
            cursor.execute(
                "INSERT INTO student_sessions (student_id,token_hash,expires_at) VALUES (%s,%s,%s)",
                (student_id, token_hash, expires.replace(tzinfo=None)),
            )
            cursor.execute("SELECT * FROM students WHERE id=%s", (student_id,))
            student = self._student(cursor.fetchone())
            conn.commit()
        return student, token, expires.isoformat()

    def student_for_session(self, token):
        token_hash = hashlib.sha256(token.encode()).hexdigest()
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(
                "SELECT s.* FROM student_sessions ss JOIN students s ON s.id=ss.student_id "
                "WHERE ss.token_hash=%s AND ss.revoked_at IS NULL AND ss.expires_at>UTC_TIMESTAMP()",
                (token_hash,),
            )
            row = cursor.fetchone()
            if row:
                cursor.execute("UPDATE student_sessions SET last_seen_at=UTC_TIMESTAMP() WHERE token_hash=%s", (token_hash,))
                conn.commit()
        return self._student(row) if row else None

    def revoke_session(self, token):
        token_hash = hashlib.sha256(token.encode()).hexdigest()
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute("UPDATE student_sessions SET revoked_at=UTC_TIMESTAMP() WHERE token_hash=%s", (token_hash,))
            conn.commit()

    def claim_request(self, request_id, timestamp):
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute("DELETE FROM api_request_nonces WHERE created_at < UTC_TIMESTAMP() - INTERVAL 10 MINUTE")
            cursor.execute(
                "INSERT IGNORE INTO api_request_nonces (request_id, requested_at) VALUES (%s, %s)",
                (request_id, timestamp),
            )
            claimed = cursor.rowcount == 1
            conn.commit()
            return claimed

    def ensure_student(self, external_user_id, email, display_name):
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(
                "SELECT * FROM students WHERE external_user_id = %s OR email = %s FOR UPDATE",
                (external_user_id, email),
            )
            student = cursor.fetchone()
            if student:
                cursor.execute(
                    "UPDATE students SET external_user_id=%s, email=%s, display_name=CASE WHEN display_name=email THEN %s ELSE display_name END WHERE id=%s",
                    (external_user_id, email, display_name, student["id"]),
                )
            else:
                cursor.execute(
                    "INSERT INTO students (external_user_id, email, display_name) VALUES (%s,%s,%s)",
                    (external_user_id, email, display_name),
                )
            cursor.execute("SELECT * FROM students WHERE external_user_id=%s", (external_user_id,))
            student = cursor.fetchone()
            conn.commit()
            return self._student(student)

    def ensure_session(self, external_user_id, email, display_name):
        """Passwordless provisioning + login for a trusted external identity
        (the SkillDARA gateway). Composes the existing ensure_student upsert
        with the same _start_session used by register/login."""
        student = self.ensure_student(external_user_id, email, display_name)
        return self._start_session(student["id"])

    def health(self):
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute("SELECT 1 AS healthy")
            return cursor.fetchone()["healthy"] == 1

    def dashboard(self, student_id):
        courses = self.list_courses(student_id)
        return {"courses": courses, "continue": self.continue_destination(student_id)}

    def list_courses(self, student_id):
        del student_id
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(
                "SELECT c.id,c.name,c.slug,c.description,c.icon_key,COUNT(t.id) AS technology_count "
                "FROM coding_courses c LEFT JOIN course_technologies ct ON ct.course_id=c.id AND ct.is_active=TRUE "
                "LEFT JOIN coding_technologies t ON t.id=ct.technology_id AND t.is_active=TRUE "
                "WHERE c.is_active=TRUE GROUP BY c.id ORDER BY c.display_order,c.id"
            )
            return [self._course(row) for row in cursor.fetchall()]

    def get_course(self, course_slug):
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(
                "SELECT c.id,c.name,c.slug,c.description,c.icon_key,COUNT(t.id) AS technology_count "
                "FROM coding_courses c LEFT JOIN course_technologies ct ON ct.course_id=c.id AND ct.is_active=TRUE "
                "LEFT JOIN coding_technologies t ON t.id=ct.technology_id AND t.is_active=TRUE "
                "WHERE c.slug=%s AND c.is_active=TRUE GROUP BY c.id",
                (course_slug,),
            )
            row = cursor.fetchone()
            if not row:
                raise ApiError("The coding course is unavailable.", 404, "course_not_found")
            return self._course(row)

    def list_technologies(self, course_slug):
        course = self.get_course(course_slug)
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(
                "SELECT t.id,t.name,t.slug,t.description,t.icon_key,COUNT(tp.id) AS topic_count "
                "FROM course_technologies ct JOIN coding_technologies t ON t.id=ct.technology_id "
                "LEFT JOIN coding_topics tp ON tp.technology_id=t.id AND tp.is_active=TRUE "
                "WHERE ct.course_id=%s AND ct.is_active=TRUE AND t.is_active=TRUE "
                "GROUP BY t.id,ct.display_order ORDER BY ct.display_order,t.id",
                (course["id"],),
            )
            return course, [self._technology(row) for row in cursor.fetchall()]

    def list_topics(self, course_slug, technology_slug, student_id=None):
        course, technologies = self.list_technologies(course_slug)
        technology = next((item for item in technologies if item["slug"] == technology_slug), None)
        if not technology:
            raise ApiError("The technology is unavailable for this course.", 404, "technology_not_found")
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(
                # Every problem in a seeded topic shares its difficulty (catalog.topic_difficulty).
                "SELECT tp.id,tp.name,tp.slug,tp.description,tp.display_order,COUNT(DISTINCT p.id) problem_count,MIN(p.difficulty) difficulty,"
                "COUNT(DISTINCT CASE WHEN spp.status='Solved' THEN p.id END) solved_count,"
                "COUNT(DISTINCT CASE WHEN spp.attempts>0 THEN p.id END) attempted_count "
                "FROM coding_topics tp LEFT JOIN coding_problems p ON p.topic_id=tp.id AND p.is_active=TRUE AND p.track='practice' "
                "LEFT JOIN student_problem_progress spp ON spp.problem_id=p.id AND spp.student_id=%s "
                "WHERE tp.technology_id=%s AND tp.is_active=TRUE AND tp.slug NOT LIKE 'professional-%%' GROUP BY tp.id ORDER BY tp.display_order,tp.id",
                (student_id or 0, technology["id"]),
            )
            topics = [self._topic_summary(row) for row in cursor.fetchall()]
        return course, technology, topics

    def get_topic(self, course_slug, technology_slug, topic_slug):
        course, technology, topics = self.list_topics(course_slug, technology_slug)
        topic_index = next((index for index, item in enumerate(topics) if item["slug"] == topic_slug), None)
        if topic_index is None:
            raise ApiError("The coding topic is unavailable.", 404, "topic_not_found")
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(
                "SELECT id,name,slug,description,learning_objectives,suggested_concepts,display_order "
                "FROM coding_topics WHERE technology_id=%s AND slug=%s AND is_active=TRUE",
                (technology["id"], topic_slug),
            )
            row = cursor.fetchone()
        topic = self._topic_summary(row)
        topic["learning_objectives"] = self._json_list(row["learning_objectives"])
        topic["suggested_concepts"] = self._json_list(row["suggested_concepts"])
        topic["previous"] = topics[topic_index - 1] if topic_index > 0 else None
        topic["next"] = topics[topic_index + 1] if topic_index + 1 < len(topics) else None
        return course, technology, topic

    def list_problems(self, student_id, course_slug, technology_slug, topic_slug):
        course, technology, topic = self.get_topic(course_slug, technology_slug, topic_slug)
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(
                "SELECT p.id,p.name,p.slug,p.description,p.difficulty,p.max_score,p.language_key,p.question_type,p.display_order,"
                "COALESCE(spp.status,'Not Started') progress,COALESCE(spp.best_score,0) best_score,COALESCE(spp.attempts,0) attempts "
                "FROM coding_problems p LEFT JOIN student_problem_progress spp ON spp.problem_id=p.id AND spp.student_id=%s "
                "WHERE p.topic_id=%s AND p.is_active=TRUE AND p.track='practice' ORDER BY p.display_order,p.id",
                (student_id, topic["id"]),
            )
            problems = [self._problem_summary(row) for row in cursor.fetchall()]
        return course, technology, topic, problems

    def problem_set(self, student_id, technology_slug=None, course_slug=None):
        """The LeetCode-style problem list: every language (technology) with
        its solved/total counts per difficulty -- only one course's languages
        when `course_slug` is given -- and every problem of one language in
        order (Easy first, then Medium, then Hard; by topic)."""
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(
                "SELECT t.id,t.name,t.slug,MIN(c.slug) course_slug,MIN(ct.display_order) ord "
                "FROM coding_technologies t JOIN course_technologies ct ON ct.technology_id=t.id AND ct.is_active=TRUE "
                "JOIN coding_courses c ON c.id=ct.course_id AND c.is_active=TRUE "
                "WHERE t.is_active=TRUE AND (%s IS NULL OR c.slug=%s) GROUP BY t.id,t.name,t.slug ORDER BY ord,t.id",
                (course_slug, course_slug),
            )
            technologies = cursor.fetchall()
            cursor.execute(
                "SELECT tp.technology_id,p.difficulty,COUNT(*) total,"
                "SUM(CASE WHEN spp.status='Solved' THEN 1 ELSE 0 END) solved "
                "FROM coding_problems p JOIN coding_topics tp ON tp.id=p.topic_id AND tp.is_active=TRUE "
                "LEFT JOIN student_problem_progress spp ON spp.problem_id=p.id AND spp.student_id=%s "
                "WHERE p.is_active=TRUE AND p.track='practice' GROUP BY tp.technology_id,p.difficulty",
                (student_id,),
            )
            counts = {}
            for row in cursor.fetchall():
                counts.setdefault(row["technology_id"], {})[row["difficulty"]] = {
                    "total": int(row["total"]), "solved": int(row["solved"] or 0)}
            languages = [{
                "slug": t["slug"], "name": t["name"], "course_slug": t["course_slug"],
                "counts": {d: counts.get(t["id"], {}).get(d, {"total": 0, "solved": 0}) for d in ("Easy", "Medium", "Hard")},
            } for t in technologies if counts.get(t["id"])]
            selected = next((t for t in technologies if t["slug"] == technology_slug), None) \
                or next((t for t in technologies if counts.get(t["id"])), None)
            problems = []
            if selected:
                cursor.execute(
                    "SELECT p.id,p.name,p.slug,p.description,p.difficulty,p.max_score,p.language_key,p.question_type,p.display_order,"
                    "COALESCE(spp.status,'Not Started') progress,COALESCE(spp.best_score,0) best_score,COALESCE(spp.attempts,0) attempts,"
                    "tp.slug topic_slug,tp.name topic_name "
                    "FROM coding_problems p JOIN coding_topics tp ON tp.id=p.topic_id "
                    "LEFT JOIN student_problem_progress spp ON spp.problem_id=p.id AND spp.student_id=%s "
                    "WHERE tp.technology_id=%s AND tp.is_active=TRUE AND p.is_active=TRUE AND p.track='practice' "
                    "ORDER BY FIELD(p.difficulty,'Easy','Medium','Hard'),tp.display_order,tp.id,p.display_order,p.id",
                    (student_id, selected["id"]),
                )
                problems = [{**self._problem_summary(row), "topic_slug": row["topic_slug"], "topic_name": row["topic_name"],
                             "number": index + 1} for index, row in enumerate(cursor.fetchall())]
        return languages, (selected["slug"] if selected else None), (selected["course_slug"] if selected else None), problems

    def list_level_problems(self, student_id, course_slug, technology_slug, difficulty):
        """Every active problem of one difficulty in a technology, across all
        its topics, in course order -- what a learner at that level practises."""
        course, technologies = self.list_technologies(course_slug)
        technology = next((item for item in technologies if item["slug"] == technology_slug), None)
        if not technology:
            raise ApiError("The technology is unavailable for this course.", 404, "technology_not_found")
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(
                "SELECT p.id,p.name,p.slug,p.description,p.difficulty,p.max_score,p.language_key,p.question_type,p.display_order,"
                "COALESCE(spp.status,'Not Started') progress,COALESCE(spp.best_score,0) best_score,COALESCE(spp.attempts,0) attempts,"
                "tp.slug topic_slug,tp.name topic_name "
                "FROM coding_problems p JOIN coding_topics tp ON tp.id=p.topic_id "
                "LEFT JOIN student_problem_progress spp ON spp.problem_id=p.id AND spp.student_id=%s "
                "WHERE tp.technology_id=%s AND tp.is_active=TRUE AND p.is_active=TRUE AND p.track='practice' AND p.difficulty=%s "
                "ORDER BY tp.display_order,tp.id,p.display_order,p.id",
                (student_id, technology["id"], difficulty),
            )
            problems = [{**self._problem_summary(row), "topic_slug": row["topic_slug"], "topic_name": row["topic_name"]}
                        for row in cursor.fetchall()]
        return course, technology, problems

    def get_problem(self, student_id, course_slug, technology_slug, topic_slug, problem_slug):
        course, technology, topic, problems = self.list_problems(student_id, course_slug, technology_slug, topic_slug)
        summary = next((problem for problem in problems if problem["slug"] == problem_slug), None)
        if not summary:
            raise ApiError("The coding problem is unavailable.", 404, "problem_not_found")
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute("SELECT * FROM coding_problems WHERE id=%s AND is_active=TRUE", (summary["id"],))
            row = cursor.fetchone()
            if row["question_type"] == "mcq":
                # Never the correct key/explanation here -- those are only
                # revealed in the submit_mcq_answer response, same as an
                # execution problem's hidden test cases aren't shown upfront.
                problem = {**summary, "options": self._json_dict(row["mcq_options_json"])}
                return course, technology, topic, problem
            cursor.execute(
                "SELECT id,stdin_text,expected_output,display_order FROM coding_test_cases "
                "WHERE problem_id=%s AND is_hidden=FALSE ORDER BY display_order",
                (summary["id"],),
            )
            public_cases = [
                {"id": case["id"], "input": case["stdin_text"], "expectedOutput": case["expected_output"], "sequence": case["display_order"]}
                for case in cursor.fetchall()
            ]
        problem = {**summary, "input_format": row["input_format"], "output_format": row["output_format"],
                   "constraints": row["constraints_text"], "examples": self._json_list(row["examples_json"]),
                   "starter_code": row["starter_code"], "judge0_language_id": row["judge0_language_id"],
                   "public_tests": public_cases}
        return course, technology, topic, problem

    def submit_mcq_answer(self, student_id, problem_id, selected_key):
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(
                "SELECT * FROM coding_problems WHERE id=%s AND is_active=TRUE AND question_type='mcq'",
                (problem_id,),
            )
            problem = cursor.fetchone()
        if not problem:
            raise ApiError("The coding problem is unavailable.", 404, "problem_not_found")
        options = self._json_dict(problem["mcq_options_json"])
        if selected_key not in options:
            raise ApiError("selectedKey is invalid.", 400, "invalid_parameter")
        correct = selected_key == problem["mcq_correct_key"]
        outcome = {
            "status": "Accepted" if correct else "Wrong Answer",
            "score": problem["max_score"] if correct else 0,
            "isCorrect": correct,
            "correctKey": problem["mcq_correct_key"],
            "explanation": problem["mcq_explanation"] or "",
            "passedTests": 1 if correct else 0,
            "totalTests": 1,
            "tests": [],
        }
        submission_id = self.save_submission(student_id, problem, f"Selected: {selected_key}", "submit", outcome)
        return {"submissionId": submission_id, "mode": "submit", **outcome}

    # --- Professional assessments ------------------------------------------
    # A timed test of three problems -- one practice Hard problem, one Expert
    # problem and one real-world task (fix or speed up given code) -- in one
    # language. Expert and real-world content (track 'professional') is never
    # listed; it opens only inside the learner's own running assessment.

    def _expire(self, cursor, student_id):
        """Closes the student's attempts whose time ran out, scoring what was done."""
        cursor.execute(
            "SELECT id FROM coding_assessments WHERE student_id=%s AND status='in_progress' AND deadline_at < UTC_TIMESTAMP()",
            (student_id,),
        )
        for row in cursor.fetchall():
            self._close(cursor, row["id"], "expired")

    def _close(self, cursor, assessment_id, status):
        cursor.execute("SELECT COALESCE(AVG(best_score),0) score FROM coding_assessment_items WHERE assessment_id=%s", (assessment_id,))
        score = round(float(cursor.fetchone()["score"]), 1)
        # Ended by proctoring: never a pass, whatever was scored before.
        passed = score >= self.ASSESSMENT_PASS and status != "terminated"
        cursor.execute(
            "UPDATE coding_assessments SET status=%s, finished_at=UTC_TIMESTAMP(), score=%s, passed=%s WHERE id=%s AND status='in_progress'",
            (status, score, passed, assessment_id),
        )
        return cursor.rowcount == 1

    def terminate_assessment(self, student_id, assessment_id):
        """Closes the student's running attempt as ended by proctoring.
        True when it was running (False when it had already ended)."""
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute("SELECT id FROM coding_assessments WHERE id=%s AND student_id=%s AND status='in_progress'",
                           (assessment_id, student_id))
            if not cursor.fetchone():
                return False
            closed = self._close(cursor, assessment_id, "terminated")
            conn.commit()
            return closed

    def student_id_by_email(self, email):
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute("SELECT id FROM students WHERE email=%s", (email,))
            row = cursor.fetchone()
        return row["id"] if row else None

    ASSESSMENT_PASS = 70

    def _technology_by_slug(self, cursor, technology_slug):
        cursor.execute("SELECT id,name,slug FROM coding_technologies WHERE slug=%s AND is_active=TRUE", (technology_slug,))
        row = cursor.fetchone()
        if not row:
            raise ApiError("The technology is unavailable.", 404, "technology_not_found")
        return row

    def _assessment_items(self, cursor, assessment_id):
        cursor.execute(
            "SELECT i.position,i.kind,i.best_score,i.attempts,p.id problem_id,p.name,p.slug,p.difficulty,p.question_type,tp.slug topic_slug "
            "FROM coding_assessment_items i JOIN coding_problems p ON p.id=i.problem_id JOIN coding_topics tp ON tp.id=p.topic_id "
            "WHERE i.assessment_id=%s ORDER BY i.position",
            (assessment_id,),
        )
        return [{"position": int(r["position"]), "kind": r["kind"], "best_score": int(r["best_score"]), "attempts": int(r["attempts"]),
                 "problem_id": r["problem_id"], "name": r["name"], "slug": r["slug"], "difficulty": r["difficulty"],
                 "question_type": r.get("question_type") or "code", "topic_slug": r["topic_slug"]} for r in cursor.fetchall()]

    @staticmethod
    def _iso(value):
        return value.isoformat() + "Z" if hasattr(value, "isoformat") else None

    def _assessment_dict(self, cursor, row):
        return {
            "id": row["id"], "status": row["status"], "technology": row.get("technology"),
            "started_at": self._iso(row["started_at"]), "deadline_at": self._iso(row["deadline_at"]),
            "finished_at": self._iso(row.get("finished_at")),
            "score": float(row["score"]) if row.get("score") is not None else None,
            "passed": None if row.get("passed") is None else bool(row["passed"]),
            "items": self._assessment_items(cursor, row["id"]),
        }

    def assessment_overview(self, student_id, technology_slug):
        """Whether this language has a Professional assessment, the running
        attempt if any, and every finished attempt."""
        from .professional_catalog import PRO_TECHNOLOGIES

        with connection() as conn, conn.cursor() as cursor:
            technology = self._technology_by_slug(cursor, technology_slug)
            self._expire(cursor, student_id)
            conn.commit()
            cursor.execute(
                "SELECT a.*,t.name technology FROM coding_assessments a JOIN coding_technologies t ON t.id=a.technology_id "
                "WHERE a.student_id=%s AND a.technology_id=%s ORDER BY a.started_at DESC",
                (student_id, technology["id"]),
            )
            attempts = [self._assessment_dict(cursor, row) for row in cursor.fetchall()]
        active = next((a for a in attempts if a["status"] == "in_progress"), None)
        return {
            "technology": {"slug": technology["slug"], "name": technology["name"]},
            "available": technology["slug"] in PRO_TECHNOLOGIES,
            "active": active,
            "attempts": [a for a in attempts if a["status"] != "in_progress"],
            "passed": sum(1 for a in attempts if a["passed"]),
            "pass_mark": self.ASSESSMENT_PASS,
        }

    def start_assessment(self, student_id, technology_slug, minutes):
        """A new attempt (three problems, or ten questions for HTML/CSS),
        preferring ones this student has not had in an earlier attempt. A
        running attempt is returned as is."""
        import random

        from .professional_catalog import MCQ_ASSESSMENT_TECHNOLOGIES

        with connection() as conn, conn.cursor() as cursor:
            technology = self._technology_by_slug(cursor, technology_slug)
            self._expire(cursor, student_id)
            cursor.execute(
                "SELECT a.*,t.name technology FROM coding_assessments a JOIN coding_technologies t ON t.id=a.technology_id "
                "WHERE a.student_id=%s AND a.status='in_progress' ORDER BY a.started_at DESC LIMIT 1",
                (student_id,),
            )
            running = cursor.fetchone()
            if running:
                conn.commit()
                if running["technology_id"] != technology["id"]:
                    raise ApiError(f"Finish your running {running['technology']} assessment first.", 409, "assessment_running")
                return self._assessment_dict(cursor, running)
            cursor.execute(
                "SELECT DISTINCT i.problem_id FROM coding_assessment_items i JOIN coding_assessments a ON a.id=i.assessment_id WHERE a.student_id=%s",
                (student_id,),
            )
            used = {row["problem_id"] for row in cursor.fetchall()}
            picks = []
            # Coding languages: one problem of each kind. HTML and CSS have no
            # code runner, so their assessment is ten multiple-choice questions.
            mcq = technology["slug"] in MCQ_ASSESSMENT_TECHNOLOGIES
            question_type = "mcq" if mcq else "code"
            for kind, condition, count in (
                ("hard", f"p.track='practice' AND p.difficulty='Hard' AND p.question_type='{question_type}'", 4 if mcq else 1),
                ("expert", "p.track='professional' AND tp.slug='professional-challenges'", 4 if mcq else 1),
                ("real_world", "p.track='professional' AND tp.slug='professional-real-world-tasks'", 2 if mcq else 1),
            ):
                cursor.execute(
                    "SELECT p.id FROM coding_problems p JOIN coding_topics tp ON tp.id=p.topic_id "
                    f"WHERE tp.technology_id=%s AND p.is_active=TRUE AND tp.is_active=TRUE AND {condition}",
                    (technology["id"],),
                )
                ids = [row["id"] for row in cursor.fetchall()]
                if not ids:
                    raise ApiError(f"There is no Professional assessment for {technology['name']} yet.", 404, "assessment_unavailable")
                fresh = [i for i in ids if i not in used]
                stale = [i for i in ids if i in used]
                random.shuffle(fresh)
                random.shuffle(stale)
                picks.extend((kind, problem_id) for problem_id in (fresh + stale)[:count])
            cursor.execute(
                "INSERT INTO coding_assessments (student_id,technology_id,status,started_at,deadline_at) "
                "VALUES (%s,%s,'in_progress',UTC_TIMESTAMP(),UTC_TIMESTAMP() + INTERVAL %s MINUTE)",
                (student_id, technology["id"], int(minutes)),
            )
            assessment_id = cursor.lastrowid
            for position, (kind, problem_id) in enumerate(picks, start=1):
                cursor.execute(
                    "INSERT INTO coding_assessment_items (assessment_id,position,problem_id,kind) VALUES (%s,%s,%s,%s)",
                    (assessment_id, position, problem_id, kind),
                )
            conn.commit()
            cursor.execute(
                "SELECT a.*,t.name technology FROM coding_assessments a JOIN coding_technologies t ON t.id=a.technology_id WHERE a.id=%s",
                (assessment_id,),
            )
            return self._assessment_dict(cursor, cursor.fetchone())

    def _running(self, cursor, student_id, assessment_id):
        self._expire(cursor, student_id)
        cursor.execute(
            "SELECT a.*,t.name technology FROM coding_assessments a JOIN coding_technologies t ON t.id=a.technology_id "
            "WHERE a.id=%s AND a.student_id=%s",
            (assessment_id, student_id),
        )
        row = cursor.fetchone()
        if not row:
            raise ApiError("This assessment is unavailable.", 404, "assessment_not_found")
        return row

    def assessment_problem(self, student_id, assessment_id, position):
        """One problem of the student's own running attempt, with its examples
        and public tests (hidden tests stay hidden)."""
        with connection() as conn, conn.cursor() as cursor:
            row = self._running(cursor, student_id, assessment_id)
            conn.commit()
            if row["status"] != "in_progress":
                raise ApiError("This assessment has ended.", 409, "assessment_ended")
            item = next((i for i in self._assessment_items(cursor, assessment_id) if i["position"] == int(position)), None)
            if item is None:
                raise ApiError("No such problem in this assessment.", 404, "assessment_problem_not_found")
            cursor.execute("SELECT * FROM coding_problems WHERE id=%s", (item["problem_id"],))
            problem = cursor.fetchone()
            cursor.execute(
                "SELECT id,stdin_text,expected_output,display_order FROM coding_test_cases WHERE problem_id=%s AND is_hidden=FALSE ORDER BY display_order",
                (item["problem_id"],),
            )
            public = [{"id": c["id"], "input": c["stdin_text"], "expectedOutput": c["expected_output"], "sequence": c["display_order"]}
                      for c in cursor.fetchall()]
        if problem["question_type"] == "mcq":
            # Options only: the answer and explanation come with the result.
            return {**self._problem_summary(problem), "kind": item["kind"], "position": item["position"],
                    "best_score": item["best_score"], "attempts": item["attempts"],
                    "options": self._json_dict(problem["mcq_options_json"])}
        return {**self._problem_summary(problem), "kind": item["kind"], "position": item["position"], "best_score": item["best_score"],
                "input_format": problem["input_format"], "output_format": problem["output_format"],
                "constraints": problem["constraints_text"], "examples": self._json_list(problem["examples_json"]),
                "starter_code": problem["starter_code"], "judge0_language_id": problem["judge0_language_id"], "public_tests": public}

    def assessment_item_for(self, student_id, problem_id):
        """The running assessment item for this problem, or None."""
        with connection() as conn, conn.cursor() as cursor:
            self._expire(cursor, student_id)
            conn.commit()
            cursor.execute(
                "SELECT i.assessment_id,i.position FROM coding_assessment_items i JOIN coding_assessments a ON a.id=i.assessment_id "
                "WHERE a.student_id=%s AND a.status='in_progress' AND i.problem_id=%s LIMIT 1",
                (student_id, problem_id),
            )
            return cursor.fetchone()

    def record_mcq_assessment_answer(self, assessment_id, position, score):
        """An assessment question can be answered once. False if it already was."""
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(
                "UPDATE coding_assessment_items SET attempts=1, best_score=%s "
                "WHERE assessment_id=%s AND position=%s AND attempts=0",
                (int(score), assessment_id, position),
            )
            conn.commit()
            return cursor.rowcount == 1

    def record_assessment_score(self, assessment_id, position, score):
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(
                "UPDATE coding_assessment_items SET attempts=attempts+1, best_score=GREATEST(best_score,%s) "
                "WHERE assessment_id=%s AND position=%s",
                (int(score), assessment_id, position),
            )
            conn.commit()

    def finish_assessment(self, student_id, assessment_id):
        with connection() as conn, conn.cursor() as cursor:
            row = self._running(cursor, student_id, assessment_id)
            if row["status"] == "in_progress":
                self._close(cursor, assessment_id, "submitted")
            conn.commit()
            return self._assessment_dict(cursor, self._running(cursor, student_id, assessment_id))

    def passed_assessments(self, email):
        """Every passed attempt (technology, finished time), for readiness and the resume."""
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(
                "SELECT t.name technology,a.score,a.finished_at FROM coding_assessments a JOIN students s ON s.id=a.student_id "
                "JOIN coding_technologies t ON t.id=a.technology_id WHERE s.email=%s AND a.passed=TRUE ORDER BY a.finished_at",
                (email,),
            )
            return cursor.fetchall()

    def technology_counts(self, student_id, technology_id):
        """Practice problems of one technology per difficulty: total and solved by this student."""
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(
                "SELECT p.difficulty,COUNT(*) total,SUM(CASE WHEN spp.status='Solved' THEN 1 ELSE 0 END) solved "
                "FROM coding_problems p JOIN coding_topics tp ON tp.id=p.topic_id AND tp.is_active=TRUE "
                "LEFT JOIN student_problem_progress spp ON spp.problem_id=p.id AND spp.student_id=%s "
                "WHERE tp.technology_id=%s AND p.is_active=TRUE AND p.track='practice' GROUP BY p.difficulty",
                (student_id, technology_id),
            )
            return {row["difficulty"]: {"total": int(row["total"]), "solved": int(row["solved"] or 0)}
                    for row in cursor.fetchall()}

    def technology_level_by_slug(self, student_id, technology_slug):
        """technology_level for one technology, by its slug."""
        with connection() as conn, conn.cursor() as cursor:
            technology = self._technology_by_slug(cursor, technology_slug)
        return technology_level(self.technology_counts(student_id, technology["id"]))

    def problem_for_evaluation(self, student_id, problem_id):
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(
                "SELECT p.*,tp.name topic_name,t.id technology_id,t.name technology_name FROM coding_problems p "
                "JOIN coding_topics tp ON tp.id=p.topic_id JOIN coding_technologies t ON t.id=tp.technology_id "
                "WHERE p.id=%s AND p.is_active=TRUE AND tp.is_active=TRUE AND t.is_active=TRUE",
                (problem_id,),
            )
            row = cursor.fetchone()
        if not row:
            raise ApiError("The coding problem is unavailable.", 404, "problem_not_found")
        del student_id
        return row

    def evaluation_cases(self, problem_id, include_hidden):
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(
                "SELECT id,stdin_text,expected_output,is_hidden,score_weight,display_order FROM coding_test_cases "
                "WHERE problem_id=%s AND (%s=TRUE OR is_hidden=FALSE) ORDER BY display_order",
                (problem_id, include_hidden),
            )
            return cursor.fetchall()

    def save_submission(self, student_id, problem, source_code, mode, outcome):
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(
                "INSERT INTO coding_submissions (student_id,problem_id,source_code,language_key,mode,status,score,passed_tests,total_tests,result_json) "
                "VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                (student_id, problem["id"], source_code, problem["language_key"], mode, outcome["status"], outcome["score"],
                 outcome["passedTests"], outcome["totalTests"], json.dumps(outcome["tests"])),
            )
            submission_id = cursor.lastrowid
            if mode == "submit":
                solved = outcome["score"] == problem["max_score"]
                cursor.execute(
                    "INSERT INTO student_problem_progress (student_id,problem_id,attempts,best_score,status,last_submission_id,first_solved_at) "
                    "VALUES (%s,%s,1,%s,%s,%s,%s) ON DUPLICATE KEY UPDATE attempts=attempts+1,best_score=GREATEST(best_score,VALUES(best_score)),"
                    "status=IF(GREATEST(best_score,VALUES(best_score))>=%s,'Solved','Attempted'),last_submission_id=VALUES(last_submission_id),"
                    "first_solved_at=COALESCE(first_solved_at,VALUES(first_solved_at))",
                    (student_id, problem["id"], outcome["score"], "Solved" if solved else "Attempted", submission_id,
                     datetime.now(timezone.utc).replace(tzinfo=None) if solved else None, problem["max_score"]),
                )
            conn.commit()
        return submission_id

    def get_submission(self, student_id, problem_id, submission_id):
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(
                "SELECT * FROM coding_submissions WHERE id=%s AND student_id=%s AND problem_id=%s",
                (submission_id, student_id, problem_id),
            )
            row = cursor.fetchone()
        if not row:
            raise ApiError("The submission is unavailable.", 404, "submission_not_found")
        row["result_json"] = self._json_list(row["result_json"])
        return row

    def save_tutor_interaction(self, student_id, problem_id, submission_id, category, explanation):
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(
                "INSERT INTO tutor_interactions (student_id,problem_id,submission_id,error_category,explanation) VALUES (%s,%s,%s,%s,%s)",
                (student_id, problem_id, submission_id, category, explanation),
            )
            conn.commit()

    # --- AI tutor conversation (tutor_policy) -----------------------------

    def latest_submission(self, student_id, problem_id):
        """The learner's most recent run or submit of this problem, or None."""
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(
                "SELECT id,status,source_code,mode,result_json FROM coding_submissions "
                "WHERE student_id=%s AND problem_id=%s ORDER BY id DESC LIMIT 1",
                (student_id, problem_id),
            )
            row = cursor.fetchone()
        if row:
            row["result_json"] = self._json_list(row["result_json"])
        return row

    def tutor_state(self, student_id, problem_id):
        """Where the learner is on this problem's hint ladder: the highest
        hint given, the run the last hint saw, and today's tutor replies."""
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(
                "SELECT COALESCE(MAX(hint_level),0) max_hint,"
                "SUM(CASE WHEN created_at >= UTC_DATE() THEN 1 ELSE 0 END) replies_today "
                "FROM tutor_messages WHERE student_id=%s AND problem_id=%s AND role='tutor'",
                (student_id, problem_id),
            )
            totals = cursor.fetchone()
            cursor.execute(
                "SELECT seen_submission_id FROM tutor_messages WHERE student_id=%s AND problem_id=%s "
                "AND role='tutor' AND kind='hint' ORDER BY id DESC LIMIT 1",
                (student_id, problem_id),
            )
            last_hint = cursor.fetchone()
        return {
            "max_hint": int(totals["max_hint"] or 0),
            "replies_today": int(totals["replies_today"] or 0),
            "has_hint": last_hint is not None,
            "last_hint_submission_id": last_hint["seen_submission_id"] if last_hint else None,
        }

    def save_tutor_exchange(self, student_id, problem_id, learner_level, kind, hint_level, student_text, reply, seen_submission_id):
        """The learner's request and the tutor's reply, in one transaction."""
        with connection() as conn, conn.cursor() as cursor:
            for role, level, content, source in (
                ("student", None, {"text": student_text}, None),
                ("tutor", hint_level, reply, reply.get("source")),
            ):
                cursor.execute(
                    "INSERT INTO tutor_messages (student_id,problem_id,role,kind,hint_level,learner_level,seen_submission_id,content,source,created_at) "
                    "VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,UTC_TIMESTAMP(6))",
                    (student_id, problem_id, role, kind, level, learner_level, seen_submission_id, json.dumps(content), source),
                )
            conn.commit()

    def tutor_history(self, student_id, problem_id, limit=60):
        """This learner's conversation with the tutor about one problem, oldest first."""
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(
                "SELECT role,kind,hint_level,content,created_at FROM tutor_messages "
                "WHERE student_id=%s AND problem_id=%s ORDER BY id DESC LIMIT %s",
                (student_id, problem_id, int(limit)),
            )
            rows = cursor.fetchall()
        return [{"role": row["role"], "kind": row["kind"], "hintLevel": row["hint_level"],
                 "content": self._json_dict(row["content"]), "createdAt": self._iso(row["created_at"])}
                for row in reversed(rows)]

    def progress_summary(self, student_id):
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(
                "SELECT COUNT(p.id) total_problems,COUNT(CASE WHEN spp.status='Solved' THEN 1 END) solved_problems,"
                "COALESCE(ROUND(AVG(COALESCE(spp.best_score,0))),0) average_score "
                "FROM coding_problems p LEFT JOIN student_problem_progress spp ON spp.problem_id=p.id AND spp.student_id=%s "
                "WHERE p.is_active=TRUE AND p.track='practice'",
                (student_id,),
            )
            row = cursor.fetchone()
        return {"totalProblems": int(row["total_problems"]), "solvedProblems": int(row["solved_problems"]), "averageScore": int(row["average_score"])}

    def student_problem_rows(self, email):
        """Every problem the student with this email has a progress row for,
        with its difficulty and topic (Phase 2 readiness summary)."""
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(
                "SELECT p.difficulty, spp.best_score, spp.status, t.name topic, tech.name technology, spp.updated_at "
                "FROM students s JOIN student_problem_progress spp ON spp.student_id=s.id "
                "JOIN coding_problems p ON p.id=spp.problem_id JOIN coding_topics t ON t.id=p.topic_id "
                "JOIN coding_technologies tech ON tech.id=t.technology_id "
                "WHERE s.email=%s AND p.track='practice'",
                (email,),
            )
            return cursor.fetchall()

    def problem_totals(self, email):
        """Active problems per difficulty in the technologies this student has
        practised -- what "all of my level" means for level progress."""
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(
                "SELECT p.difficulty, COUNT(*) total FROM coding_problems p JOIN coding_topics t ON t.id=p.topic_id "
                "WHERE p.is_active=TRUE AND p.track='practice' AND t.is_active=TRUE AND t.technology_id IN ("
                "SELECT DISTINCT t2.technology_id FROM students s JOIN student_problem_progress spp ON spp.student_id=s.id "
                "JOIN coding_problems p2 ON p2.id=spp.problem_id JOIN coding_topics t2 ON t2.id=p2.topic_id WHERE s.email=%s) "
                "GROUP BY p.difficulty",
                (email,),
            )
            return {row["difficulty"]: int(row["total"]) for row in cursor.fetchall()}

    def record_activity(self, student_id, course_slug, technology_slug=None, topic_slug=None):
        course = self.get_course(course_slug)
        technology = None
        topic = None
        if technology_slug:
            _, technologies = self.list_technologies(course_slug)
            technology = next((item for item in technologies if item["slug"] == technology_slug), None)
            if not technology:
                raise ApiError("The technology is unavailable for this course.", 404, "technology_not_found")
        if topic_slug:
            if not technology:
                raise ApiError("technologySlug is required with topicSlug.", 400, "invalid_activity")
            _, _, topic = self.get_topic(course_slug, technology_slug, topic_slug)
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(
                "INSERT INTO student_coding_activity (student_id,course_id,technology_id,topic_id) VALUES (%s,%s,%s,%s)",
                (student_id, course["id"], technology["id"] if technology else None, topic["id"] if topic else None),
            )
            created = cursor.lastrowid
            conn.commit()
        return {"id": created, "destination": self._destination(course, technology, topic)}

    def continue_destination(self, student_id):
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(
                "SELECT c.name course_name,c.slug course_slug,t.name technology_name,t.slug technology_slug,"
                "tp.name topic_name,tp.slug topic_slug,a.last_accessed_at "
                "FROM student_coding_activity a JOIN coding_courses c ON c.id=a.course_id "
                "LEFT JOIN coding_technologies t ON t.id=a.technology_id "
                "LEFT JOIN coding_topics tp ON tp.id=a.topic_id "
                "WHERE a.student_id=%s AND c.is_active=TRUE ORDER BY a.last_accessed_at DESC,a.id DESC LIMIT 1",
                (student_id,),
            )
            row = cursor.fetchone()
        if not row:
            return {"label": "Coding Practice", "href": "/coding", "kind": "dashboard"}
        course = {"name": row["course_name"], "slug": row["course_slug"]}
        technology = {"name": row["technology_name"], "slug": row["technology_slug"]} if row["technology_slug"] else None
        topic = {"name": row["topic_name"], "slug": row["topic_slug"]} if row["topic_slug"] else None
        return self._destination(course, technology, topic)

    def get_profile(self, student_id):
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute("SELECT * FROM students WHERE id=%s", (student_id,))
            return self._student(cursor.fetchone())

    def update_profile(self, student_id, display_name, bio, timezone):
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(
                "UPDATE students SET display_name=%s,bio=%s,timezone=%s WHERE id=%s",
                (display_name, bio or None, timezone, student_id),
            )
            conn.commit()
        return self.get_profile(student_id)

    @staticmethod
    def _student(row):
        return {
            "id": row["id"], "email": row["email"], "display_name": row["display_name"],
            "bio": row.get("bio"), "timezone": row["timezone"], "is_active": bool(row["is_active"]),
        }

    @staticmethod
    def _course(row):
        return {"id": row["id"], "name": row["name"], "slug": row["slug"], "description": row["description"], "icon": row["icon_key"], "technology_count": int(row["technology_count"])}

    @staticmethod
    def _technology(row):
        return {"id": row["id"], "name": row["name"], "slug": row["slug"], "description": row["description"], "icon": row["icon_key"], "topic_count": int(row["topic_count"])}

    @staticmethod
    def _topic_summary(row):
        problem_count = int(row.get("problem_count", 0))
        solved_count = int(row.get("solved_count", 0))
        attempted_count = int(row.get("attempted_count", 0))
        progress = "Solved" if problem_count and solved_count == problem_count else "In Progress" if attempted_count else "Not Started"
        return {"id": row["id"], "name": row["name"], "slug": row["slug"], "description": row["description"], "sequence": int(row["display_order"]), "problem_count": problem_count, "progress": progress,
                "difficulty": row.get("difficulty")}

    @staticmethod
    def _problem_summary(row):
        return {"id": row["id"], "name": row["name"], "slug": row["slug"], "description": row["description"],
                "difficulty": row["difficulty"], "max_score": int(row["max_score"]), "language": row["language_key"],
                "question_type": row.get("question_type", "code"),
                "sequence": int(row["display_order"]), "progress": row.get("progress", "Not Started"),
                "best_score": int(row.get("best_score", 0)), "attempts": int(row.get("attempts", 0))}

    def record_llm_usage(self, provider, model_name, prompt_tokens, completion_tokens, total_tokens, request_type, user_id=None):
        """Best-effort — a usage-logging failure must never break the AI
        Tutor call it's attached to. `user_id` is the verified SkillDARA
        identity (`X-DigiDARA-User-Id`, forwarded by the orchestrator
        gateway) that triggered the call, so usage can be reported per user
        instead of as a platform-wide total."""
        try:
            with connection() as conn, conn.cursor() as cursor:
                cursor.execute(
                    """INSERT INTO llm_usage
                         (user_id, provider, model_name, prompt_tokens, completion_tokens, total_tokens, request_type)
                       VALUES (%s,%s,%s,%s,%s,%s,%s)""",
                    (user_id, provider, model_name, prompt_tokens, completion_tokens, total_tokens, request_type),
                )
                conn.commit()
        except Exception:
            current_app.logger.warning("failed to record LLM usage", exc_info=True)

    def get_llm_usage_summary(self, user_id=None):
        """Token usage for this agent, scoped to the verified SkillDARA
        identity that made the calls — backs the Settings > Usage dashboard.
        Without a verified identity there is nothing safe to attribute the
        request to, so this returns all-zero totals rather than a
        platform-wide aggregate."""
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(
                """SELECT COUNT(*) AS total_requests,
                          COALESCE(SUM(prompt_tokens),0) AS prompt_tokens,
                          COALESCE(SUM(completion_tokens),0) AS completion_tokens,
                          COALESCE(SUM(total_tokens),0) AS total_tokens
                   FROM llm_usage WHERE user_id = %s""",
                (user_id,),
            )
            totals = cursor.fetchone()
            cursor.execute(
                "SELECT request_type, COALESCE(SUM(total_tokens),0) AS tokens FROM llm_usage WHERE user_id = %s GROUP BY request_type",
                (user_id,),
            )
            # `user_id = NULL` never matches in SQL, so an unverified caller
            # naturally gets all-zero totals and an empty breakdown here.
            by_type = cursor.fetchall()
        return {
            "agent_name": "codeforge_agent",
            "total_requests": totals["total_requests"],
            "total_tokens": int(totals["total_tokens"]),
            "prompt_tokens": int(totals["prompt_tokens"]),
            "completion_tokens": int(totals["completion_tokens"]),
            "by_request_type": {row["request_type"]: int(row["tokens"]) for row in by_type},
        }

    @staticmethod
    def _json_list(value):
        if isinstance(value, list):
            return value
        return json.loads(value) if value else []

    @staticmethod
    def _json_dict(value):
        if isinstance(value, dict):
            return value
        return json.loads(value) if value else {}

    @staticmethod
    def _destination(course, technology=None, topic=None):
        href = f"/coding/courses/{course['slug']}"
        label = course["name"]
        kind = "course"
        if technology:
            href += f"/{technology['slug']}"
            label = technology["name"]
            kind = "technology"
        if topic:
            href += f"/{topic['slug']}"
            label = topic["name"]
            kind = "topic"
        return {"label": label, "href": href, "kind": kind}
