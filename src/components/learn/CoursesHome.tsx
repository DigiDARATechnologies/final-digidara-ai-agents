import type { OpenAgent } from "./LessonBody";
import LearningHub from "./LearningHub";
import "../LearningDashboard.css";

/** The Courses page: the Learning Hub (tutorials, aptitude, interview questions). */
export default function CoursesHome({ onBack, onOpenAgent, onBuyCoins, onOpenCompanyPrep, initialCourse, initialLesson }: { onBack?: () => void; onOpenAgent?: OpenAgent; onBuyCoins?: () => void; onOpenCompanyPrep?: () => void; initialCourse?: string; initialLesson?: string }) {
  return (
    <div className="pv-page ld-page lh-page">
      <div className="pv-inner ld-inner">
        {onBack && <button className="hp-back" onClick={onBack}>← Back</button>}
        <LearningHub onOpenAgent={onOpenAgent} onBuyCoins={onBuyCoins} onOpenCompanyPrep={onOpenCompanyPrep} initialCourse={initialCourse} initialLesson={initialLesson} />
      </div>
    </div>
  );
}
