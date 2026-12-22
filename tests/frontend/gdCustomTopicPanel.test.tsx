/**
 * @jest-environment jsdom
 */
import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { GdCustomTopicPanel } from "../../src/components/GdCustomTopicPanel";

describe("GdCustomTopicPanel", () => {
  test("validates empty input and submits on Start Discussion click or Enter key", () => {
    const onStartDiscussion = jest.fn();
    render(<GdCustomTopicPanel onStartDiscussion={onStartDiscussion} />);

    const input = screen.getByLabelText(/enter your custom group discussion topic/i);
    const submitBtn = screen.getByRole("button", { name: /start discussion/i });

    // Empty submit shows validation error and does not call onStartDiscussion
    fireEvent.click(submitBtn);
    expect(screen.getByRole("alert")).toHaveTextContent(/please enter a topic/i);
    expect(onStartDiscussion).not.toHaveBeenCalled();

    // Typing and submitting via form/Enter calls onStartDiscussion with trimmed topic
    fireEvent.change(input, { target: { value: "  Universal Basic Income  " } });
    fireEvent.submit(screen.getByTestId("gd-custom-topic-panel"));
    expect(onStartDiscussion).toHaveBeenCalledTimes(1);
    expect(onStartDiscussion).toHaveBeenCalledWith("Universal Basic Income");
  });
});
