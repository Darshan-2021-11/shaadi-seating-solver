import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setDemoMode } from "../lib/demoMode";
import { sampleEvent, sampleSolve } from "../test/sampleSolve";
import Scoreboard from "./Scoreboard";

describe("Scoreboard", () => {
  beforeEach(() => setDemoMode(true));
  afterEach(cleanup);

  it("renders the tiles for a finished solve", () => {
    render(<Scoreboard event={sampleEvent} solve={sampleSolve} />);
    const board = screen.getByTestId("scoreboard");
    expect(within(screen.getByTestId("tile-broken")).getByText("0")).toBeInTheDocument();
    expect(within(screen.getByTestId("tile-elders")).getByText("1/2")).toBeInTheDocument();
    expect(within(screen.getByTestId("tile-group")).getByText("88%")).toBeInTheDocument();
    expect(within(screen.getByTestId("tile-rules")).getByText("2/2")).toBeInTheDocument();
    const best = within(board).getByText(/\(best\)/);
    expect(best).toHaveTextContent("seed 3: 42");
    expect(within(board).getByText(/seed 2: 35/)).toHaveTextContent("· 1 broken");
    expect(within(board).getByText("Best of 4 parallel runs on AWS Step Functions + Lambda")).toBeInTheDocument();
  });

  it("hides the AWS caption and uses plain labels when demo mode is off", () => {
    setDemoMode(false);
    render(<Scoreboard event={sampleEvent} solve={sampleSolve} />);
    const board = screen.getByTestId("scoreboard");
    expect(within(board).queryByText("Best of 4 parallel runs on AWS Step Functions + Lambda")).toBeNull();
    expect(board.textContent ?? "").not.toMatch(/attempt|run|seed|best of/i);
    expect(within(board).getByText("Rules broken")).toBeInTheDocument();
    expect(within(board).getByText("Your rules kept")).toBeInTheDocument();
  });

  it("renders nothing while the solve is running", () => {
    const { container } = render(
      <Scoreboard event={sampleEvent} solve={{ ...sampleSolve, status: "RUNNING", result: null }} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
