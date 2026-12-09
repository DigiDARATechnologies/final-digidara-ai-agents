import { fireEvent, render, screen, within } from "@testing-library/react";
import ApplicationsStatsPanel from "../../src/components/admin/ApplicationsStatsPanel";
import { adminApplicationStats, adminUserApplications } from "../../src/lib/jobFetchApi";

jest.mock("../../src/lib/jobFetchApi", () => ({
  adminApplicationStats: jest.fn(),
  adminUserApplications: jest.fn(),
}));

const stats = {
  summary: { applications: 9, students_applied: 3, jobs_applied_to: 5, apply_clicks: 14, students_clicked: 4,
    clicked_not_marked: 6, students: 12, profiles_completed: 10, percent_of_students_applied: 25, days: 30 },
  by_status: [{ status: "applied", applications: 7 }, { status: "interview", applications: 2 }],
  daily: [{ day: "2026-12-09", applications: 4, students: 2 }],
  top_jobs: [{ id: 5, title: "Data Analyst", company: "Acme", location: "Chennai", applications: 3 }],
  by_company: [{ company: "Acme", applications: 3, students: 2 }],
  by_category: [{ category: "Data", applications: 4 }],
  by_location: [{ location: "Chennai", applications: 5 }],
  by_source: [{ source: "adzuna", applications: 6 }],
  students: [{ user_id: "u1", full_name: "Asha", applications: 4, interviews_or_offers: 1, apply_clicks: 6,
    last_activity_at: "2026-12-09T10:00:00" }],
};

beforeEach(() => {
  (adminApplicationStats as jest.Mock).mockReset().mockResolvedValue(stats);
  (adminUserApplications as jest.Mock).mockReset().mockResolvedValue({ user_id: "u1", applications: [
    { id: 5, title: "Data Analyst", company: "Acme", location: "Chennai", category: "Data", apply_url: "https://x.io",
      application_status: null, applied_at: null, apply_clicks: 2, last_apply_click_at: "2026-12-09T10:00:00" },
  ] });
});

test("shows applications, apply clicks and each student's jobs", async () => {
  render(<ApplicationsStatsPanel people={{ u1: { id: "u1", name: "Asha Kumar", email: "asha@example.com" } as never }} />);
  expect(await screen.findByText("25% of 12 students")).toBeInTheDocument();
  expect(screen.getByText("by 4 students")).toBeInTheDocument();
  // Interviews and offers come from the status breakdown.
  expect(within(screen.getByText("Interviews or offers").closest(".admin-kpi") as HTMLElement).getByText("2")).toBeInTheDocument();
  expect(screen.getByText("Asha Kumar")).toBeInTheDocument();
  expect(screen.getByText("asha@example.com")).toBeInTheDocument();

  fireEvent.click(screen.getByText("View jobs"));
  expect(adminUserApplications).toHaveBeenCalledWith("u1");
  expect(await screen.findByText("Opened only")).toBeInTheDocument();
});

test("changing the period asks for that period", async () => {
  render(<ApplicationsStatsPanel people={{}} />);
  await screen.findByText("25% of 12 students");
  fireEvent.change(screen.getByDisplayValue("Last 30 days"), { target: { value: "7" } });
  expect(adminApplicationStats).toHaveBeenLastCalledWith(7);
  expect(await screen.findByText("25% of 12 students")).toBeInTheDocument();
});

test("an error is shown instead of numbers", async () => {
  (adminApplicationStats as jest.Mock).mockRejectedValue(new Error("Administrator authorization required"));
  render(<ApplicationsStatsPanel people={{}} />);
  expect(await screen.findByText("Administrator authorization required")).toBeInTheDocument();
  expect(screen.queryByText("Students")).not.toBeInTheDocument();
});
